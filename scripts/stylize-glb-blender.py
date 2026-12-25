"""Makes the raw models from Hunyuan3D look as if they had been made and painted by hand, for public/models/.

    py scripts/stylize-glb-blender.py                         whatever is new in tmp_assets/raw_glb/
    py scripts/stylize-glb-blender.py robot cub               just these, even if they are not new
    py scripts/stylize-glb-blender.py robot --render-avatar   and draws public/avatars/robot.webp anew from the model

A portrait is only ever replaced with that last option. Also builds public/models/for-sale-sign.glb as long as there
is none. Needs Blender 4.2 or later, like render-illustrated-assets.py, whose brush it uses.
"""

import importlib.util
import math
import os
import sys
from pathlib import Path

try:
    import bpy
except ImportError:
    from in_blender import run

    run(__file__)

import bmesh  # noqa: E402  (only there inside of Blender)
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW, MODELS = ROOT / "tmp_assets" / "raw_glb", ROOT / "public" / "models"
SIGN = "for-sale-sign"

FACES = 4500
TEXTURE = 512
#: Nothing on the table shines more than painted clay, and there is nothing around it that metal could mirror.
LEAST_ROUGHNESS, MOST_METAL = 0.82, 0.05
#: Red, green, blue: the light on the board is that of a sunny morning.
WARMTH = np.array([1.04, 1.0, 0.91], dtype=np.float32)
#: Edges sharper than this stay edges, so that a roof does not look inflated.
EDGE = math.radians(45)

spec = importlib.util.spec_from_file_location("brush", ROOT / "scripts" / "render-illustrated-assets.py")
brush = importlib.util.module_from_spec(spec)
spec.loader.exec_module(brush)

# ---------- Files ----------


def load(file):
    """All of its meshes as a single object that stands where it stood."""
    bpy.ops.import_scene.gltf(filepath=str(file), import_shading="SMOOTH")
    meshes = [thing for thing in bpy.context.scene.objects if thing.type == "MESH" and thing.data.polygons]
    if not meshes:
        raise ValueError("there is no mesh in it")
    bpy.context.view_layer.update()
    for thing in meshes:
        where = thing.matrix_world.copy()
        thing.parent = None
        thing.modifiers.clear()
        thing.shape_key_clear()
        thing.data = thing.data.copy()
        thing.data.transform(where)
        if where.determinant() < 0:
            thing.data.flip_normals()
        thing.matrix_world = Matrix()
    select(*meshes)
    if len(meshes) > 1:
        bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    for other in [thing for thing in bpy.context.scene.objects if thing != whole]:
        bpy.data.objects.remove(other)
    return whole


def select(*things):
    bpy.ops.object.select_all(action="DESELECT")
    for thing in things:
        thing.select_set(True)
    bpy.context.view_layer.objects.active = things[0]


def save(thing, name):
    thing.name = thing.data.name = name
    select(thing)
    MODELS.mkdir(parents=True, exist_ok=True)
    # Never half a file where the game would find it.
    target, part = MODELS / f"{name}.glb", MODELS / f"{name}.part.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(part),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_image_format="WEBP",
        export_image_quality=82,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    os.replace(part, target)
    print(f"{name}: {triangles(thing)} faces, {target.stat().st_size // 1024} KB")


# ---------- Shape ----------

triangles = lambda thing: sum(len(polygon.vertices) - 2 for polygon in thing.data.polygons)


def bounds(thing):
    points = np.empty(len(thing.data.vertices) * 3, dtype=np.float32)
    thing.data.vertices.foreach_get("co", points)
    points = points.reshape(-1, 3)
    return points.min(axis=0), points.max(axis=0)


def simplify(thing):
    low, high = bounds(thing)
    shape = bmesh.new()
    shape.from_mesh(thing.data)
    # A file has every seam of the picture twice, and each would tear open.
    bmesh.ops.remove_doubles(shape, verts=shape.verts, dist=float(max(high - low)) * 1e-5)
    shape.to_mesh(thing.data)
    shape.free()
    if triangles(thing) > FACES:
        fewer = thing.modifiers.new("Fewer faces", "DECIMATE")
        fewer.ratio = FACES / triangles(thing)
        fewer.use_collapse_triangulate = True
        select(thing)
        bpy.ops.object.modifier_apply(modifier=fewer.name)
    thing.data.shade_smooth()
    thing.data.set_sharp_from_angle(angle=EDGE)


def stand(thing):
    """One unit at its largest, in the middle, with its base on the ground. Up is z in here, and y in the file."""
    low, high = bounds(thing)
    middle = Vector(((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]))
    thing.data.transform(Matrix.Scale(1 / float(max(high - low)), 4) @ Matrix.Translation(-middle))


# ---------- Paint ----------


def shader_of(material):
    return next((node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED"), None) if material and material.node_tree else None


def picture_of(material):
    """The one that its color comes from, however many nodes there are in between."""
    shader = shader_of(material)
    ways, seen = [shader.inputs["Base Color"]] if shader else [], set()
    while ways:
        for link in ways.pop().links:
            node = link.from_node
            if node.type == "TEX_IMAGE" and node.image:
                return node.image
            if node.name not in seen:
                seen.add(node.name)
                ways += node.inputs
    return None


def lower(socket, change, instead):
    """`change` for a plain value. A map of it goes, since every spot on it could shine, and `instead` takes its place."""
    if socket.is_linked:
        for link in list(socket.links):
            socket.id_data.links.remove(link)
        socket.default_value = instead
    else:
        socket.default_value = change(socket.default_value)


def make_matte(thing):
    warmed = set()
    for slot in thing.material_slots:
        shader = shader_of(slot.material)
        if not shader:
            continue
        lower(shader.inputs["Roughness"], lambda value: max(value, LEAST_ROUGHNESS), 0.9)
        lower(shader.inputs["Metallic"], lambda value: min(value, MOST_METAL), 0.0)
        # The game gives these the color of a player.
        if "OwnerTint" in slot.material.name:
            continue
        picture = picture_of(slot.material)
        if not picture:
            color = shader.inputs["Base Color"].default_value
            color[:3] = np.minimum(np.array(color[:3]) * WARMTH, 1)
        elif picture.name not in warmed:
            warmed.add(picture.name)
            warm_up(picture)


def warm_up(picture):
    if max(picture.size) > TEXTURE:
        share = TEXTURE / max(picture.size)
        picture.scale(*(max(round(side * share), 1) for side in picture.size))
    pixels = np.empty(len(picture.pixels), dtype=np.float32)
    picture.pixels.foreach_get(pixels)
    colors = pixels.reshape(-1, picture.channels)[:, :3]
    colors[:] = np.minimum(colors * WARMTH[: colors.shape[1]], 1)
    picture.pixels.foreach_set(pixels)
    picture.update()
    # The file would otherwise get the picture as it came.
    picture.pack()


# ---------- What is made here ----------


def stylize(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    thing = load(RAW / f"{name}.glb")
    simplify(thing)
    stand(thing)
    make_matte(thing)
    save(thing, name)


def draw_avatar(name):
    def build():
        thing = load(MODELS / f"{name}.glb")
        for slot in thing.material_slots:
            shader, picture = shader_of(slot.material), picture_of(slot.material)
            color = shader.inputs["Base Color"].default_value[:3] if shader else (0.8, 0.8, 0.8)
            slot.material = brush.paint("#ffffff", picture=picture) if picture else brush.paint(written(color))
        for collection in list(thing.users_collection):
            collection.objects.unlink(thing)
        bpy.data.collections["Figure"].objects.link(thing)
        thing["ink"] = 1.0
        brush.parts.append(thing)

    # Not the .blend of the figure that has been modelled by hand.
    brush.draw(build, 28, True, ROOT / "public" / "avatars" / f"{name}.webp", ROOT / "tmp_assets" / "blend" / f"{name}-from-glb.blend")


def written(color):
    """From linear light to #rrggbb."""
    return "#" + "".join(f"{round((v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055) * 255):02x}" for v in color)


#: Where each paint is in the picture of the sign: left, bottom, right, top.
OAK, BARK, BRASS, RED, INK = (0, 0.5, 1, 1), (0, 0.25, 1, 0.5), (0, 0, 0.5, 0.25), (0.5, 0, 0.75, 0.25), (0.75, 0, 1, 0.25)


def paint_sign():
    """Oak, brass and lacquer the way a hand would paint them: a ground, long dry strokes along the grain, a few dark lines."""
    side = 256
    chance = np.random.default_rng(8)
    sheet = np.ones((side, side, 4), dtype=np.float32)
    along = np.linspace(0, 1, side)

    def field(place, color, strokes, lines=0):
        left, bottom, right, top = (round(edge * side) for edge in place)
        width, height = right - left, top - bottom
        across, x = np.arange(height)[:, None], along[None, :width]
        ground = np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)])
        # The grain sways a little on its way.
        row = across + 2.2 * np.sin(x * 9 + across * 0.05) + 1.1 * np.sin(x * 23)
        hairs = np.interp(row.ravel(), np.arange(-8, height + 8, 1.6), chance.normal(size=len(np.arange(-8, height + 8, 1.6)))).reshape(row.shape)
        dry = np.interp(np.tile(x * 14, (height, 1)).ravel(), np.arange(16), chance.normal(size=16)).reshape(row.shape)
        light = 1 + strokes * (0.7 * hairs + 0.3 * dry)
        for at in chance.uniform(0.08, 0.92, size=lines) * height:
            light *= 1 - 0.42 * np.exp(-(((row - at) / 0.8) ** 2))
        sheet[bottom:top, left:right, :3] = np.clip(ground * light[..., None], 0, 1)

    field(OAK, "#c48d50", 0.06, lines=7)
    field(BARK, "#94602f", 0.07, lines=3)
    field(BRASS, "#e3b34f", 0.04)
    field(RED, "#c23a2a", 0.05)
    field(INK, brush.INK, 0.03)
    picture = bpy.data.images.new("Sign", side, side)
    picture.pixels.foreach_set(sheet.ravel())
    picture.pack()
    return picture


def build_sign():
    """Biển cọc rao bán: a stake, a board nailed to it, and on that a brass plate with a red house."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    material = bpy.data.materials.new("Sign")
    if not material.node_tree:
        material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = shader_of(material)
    look = nodes.new("ShaderNodeTexImage")
    look.image = paint_sign()
    material.node_tree.links.new(look.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value, shader.inputs["Metallic"].default_value = 0.9, 0.0
    parts = []

    def cut(outline, thick, place, at, turn=0.0, soft=0.012):
        """Sawn out of a board: an outline as seen from the front, (x, z). Its rounded edges are drawn in ink."""
        shape = bmesh.new()
        front = shape.faces.new([shape.verts.new((x, 0, z)) for x, z in outline])
        back = bmesh.ops.extrude_face_region(shape, geom=[front])["geom"]
        bmesh.ops.translate(shape, vec=(0, thick, 0), verts=[v for v in back if isinstance(v, bmesh.types.BMVert)])
        bmesh.ops.recalc_face_normals(shape, faces=shape.faces)
        flat = [face.normal.copy() for face in shape.faces]
        rims = [edge for edge in shape.edges if edge.calc_face_angle(0) > math.radians(20)]
        bmesh.ops.bevel(shape, geom=rims, offset=soft, segments=2, profile=0.6, affect="EDGES")
        uv = shape.loops.layers.uv.new("UVMap")
        low = [min(v.co[i] for v in shape.verts) for i in range(3)]
        size = [max(v.co[i] for v in shape.verts) - low[i] for i in range(3)]
        # The grain runs along the longest side.
        grain = size.index(max(size))
        left, bottom, right, top = place
        for face in shape.faces:
            is_edge = max(face.normal.dot(way) for way in flat) < 0.985
            facing = max(range(3), key=lambda i: abs(face.normal[i]))
            u, v = sorted((i for i in range(3) if i != facing), key=lambda i: i != grain)
            for loop in face.loops:
                if is_edge:
                    loop[uv].uv = ((INK[0] + INK[2]) / 2, (INK[1] + INK[3]) / 2)
                    continue
                across, up = ((loop.vert.co[i] - low[i]) / max(size) for i in (u, v))
                loop[uv].uv = (left + (right - left) * (0.03 + 0.94 * across), bottom + (top - bottom) * (0.06 + 0.88 * up))
        mesh = bpy.data.meshes.new("Part")
        shape.to_mesh(mesh)
        shape.free()
        mesh.transform(Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Y"))
        mesh.materials.append(material)
        part = bpy.data.objects.new("Part", mesh)
        bpy.context.scene.collection.objects.link(part)
        parts.append(part)

    def plank(width, height, slack=0.0):
        """Not quite straight, because somebody has sawn it by hand."""
        w, h = width / 2, height / 2
        return [(-w, -h + slack), (w, -h), (w - slack, h), (-w + slack * 0.6, h - slack)]

    tilt = math.radians(-3)
    cut([(-0.055, 0), (0.055, 0), (0.05, 0.93), (0, 1), (-0.05, 0.93)], 0.1, BARK, (0, 0.02, 0))
    cut(plank(0.72, 0.42, 0.016), 0.06, OAK, (0, -0.04, 0.66), tilt, soft=0.016)
    cut(plank(0.54, 0.27, 0.006), 0.022, BRASS, (0, -0.06, 0.66), tilt, soft=0.01)
    # With a chimney and a door, since a plain one looks like an arrow.
    walls = [(-0.085, -0.09), (0.085, -0.09), (0.085, 0.005), (0.115, 0.005), (0.075, 0.041), (0.075, 0.088), (0.043, 0.088), (0.043, 0.069), (0, 0.105)]
    cut([*walls, (-0.115, 0.005), (-0.085, 0.005)], 0.02, RED, (0, -0.078, 0.658), tilt, soft=0.006)
    cut([(-0.024, -0.085), (0.024, -0.085), (0.024, -0.018), (-0.024, -0.018)], 0.012, BARK, (0, -0.086, 0.658), tilt, soft=0.005)
    for x, z in ((-0.315, 0.165), (0.315, 0.165), (-0.315, -0.165), (0.315, -0.165)):
        nail = [(0.02 * math.cos(a), 0.02 * math.sin(a)) for a in (i / 8 * math.tau for i in range(8))]
        spot = Matrix.Rotation(tilt, 3, "Y") @ Vector((x, 0, z))
        cut(nail, 0.02, BRASS, (spot.x, -0.052, spot.z + 0.66), soft=0.004)

    select(*parts)
    bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    whole.data.shade_smooth()
    whole.data.set_sharp_from_angle(angle=EDGE)
    stand(whole)
    save(whole, SIGN)


# ---------- Work ----------


def main():
    words = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    names = [word for word in words if not word.startswith("--")]
    if options := set(words) - set(names) - {"--render-avatar"}:
        sys.exit(f"Unknown: {', '.join(options)}. There is: --render-avatar")
    raw = {file.stem: file for file in sorted(RAW.glob("*.glb"))}
    if missing := [name for name in names if name not in raw]:
        sys.exit(f"Not in {RAW.relative_to(ROOT).as_posix()}/: {', '.join(missing)}. There are: {', '.join(raw) or 'none'}")

    def is_new(name):
        made = MODELS / f"{name}.glb"
        return not made.exists() or made.stat().st_mtime < raw[name].stat().st_mtime

    broken = []
    for name in names or [name for name in raw if is_new(name)]:
        try:
            stylize(name)
            if "--render-avatar" in words and name in brush.FIGURES and brush.FIGURES[name][1] == "avatars":
                draw_avatar(name)
        # One bad file is no reason to leave the others.
        except Exception as error:
            print(f"{name}: {type(error).__name__}: {error}")
            broken.append(name)
    if not (MODELS / f"{SIGN}.glb").exists():
        build_sign()
    if broken:
        sys.exit(1)


if __name__ == "__main__":
    main()
