"""Models the six figures and the four icons, and paints them like gouache in a storybook.

    py scripts/render-illustrated-assets.py                 all of them, straight into public/
    py scripts/render-illustrated-assets.py robot gold-coin  just these

Needs Blender 4.2 or later (free, https://www.blender.org/download/), which it finds by itself, and no window.
Next to the pictures it leaves tmp_assets/blend/<name>.blend, to change something by hand: F12 in there draws the
same picture, Image > Save As puts it into public/. And tmp_assets/preview_handdrawn_sheet.png shows all of them.
"""

import math
import os
import random
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TMP = ROOT / "tmp_assets"
SIZE = 512
INK = "#382114"

try:
    import bpy
except ImportError:
    bpy = None


def find_blender():
    """The newest one, wherever it is usually installed. BLENDER may name another one."""
    folders = [Path(os.environ.get(name, "")) / "Blender Foundation" for name in ("ProgramFiles", "LOCALAPPDATA")]
    installed = [path for folder in folders if folder.is_dir() for path in folder.glob("Blender */blender.exe")]
    version = lambda path: [int(part) for part in path.parent.name.split()[-1].split(".") if part.isdigit()]
    return os.environ.get("BLENDER") or shutil.which("blender") or max(installed, key=version, default=None)


if bpy is None:
    blender = find_blender()
    if not blender:
        sys.exit(
            "Blender was not found. Install it from https://www.blender.org/download/ (into C:\\Program Files\\Blender Foundation\\),\n"
            "or put the path of blender.exe into the environment variable BLENDER. Nothing has been changed."
        )
    command = [str(blender), "--background", "--factory-startup", "--python-exit-code", "1", "--python", __file__, "--", *sys.argv[1:]]
    sys.exit(subprocess.run(command).returncode)

import bmesh  # noqa: E402  (only there inside of Blender)
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

# ---------- Paint ----------


def rgb(color):
    """From how it is written, #rrggbb, to the linear light that Blender mixes in."""
    values = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values]


def blend(a, b, share):
    pair = [[int(color[i : i + 2], 16) for i in (1, 3, 5)] for color in (a, b)]
    return "#" + "".join(f"{round(x + (y - x) * share):02x}" for x, y in zip(*pair))


def shade(color, depth):
    """Never gray or black: a shadow is the same paint with some warm brown and purple in it."""
    values = [int(color[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(v * (1 - depth * loss)):02x}" for v, loss in zip(values, (0.62, 0.88, 0.8)))


def sunlit(color, light):
    """The same paint with cream in it. Red would turn pink from that, so it gets some orange."""
    r, g, b = (int(color[i : i + 2], 16) for i in (1, 3, 5))
    return blend(color, "#ff9450", light * 0.8) if r > 2 * max(g, b) else blend(color, "#fff2d2", light)


paints = {}


def paint(color, depth=0.5, light=0.42):
    """Three flat tones with brushed edges: a shadow, the paint itself, and where the sun is, some cream in it."""
    key = (color, depth, light)
    if key in paints:
        return paints[key]
    material = paints[key] = bpy.data.materials.new(color)
    material.use_backface_culling = False
    if not material.node_tree:
        material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()

    def add(kind, *wires, **settings):
        node = nodes.new(kind)
        for name, value in settings.items():
            setattr(node, name, value)
        for socket, value in wires:
            if isinstance(value, bpy.types.NodeSocket):
                links.new(value, node.inputs[socket])
            else:
                node.inputs[socket].default_value = value
        return node

    place = add("ShaderNodeNewGeometry")
    # Large blots of water, and the hairs of the brush, which was pulled mostly downwards.
    blots = add("ShaderNodeTexNoise", ("Vector", place.outputs["Position"]), ("Scale", 2.6), ("Detail", 3.0))
    pull = add("ShaderNodeVectorMath", (0, place.outputs["Position"]), (1, (11.0, 11.0, 3.2)), operation="MULTIPLY")
    hairs = add("ShaderNodeTexNoise", ("Vector", pull.outputs[0]), ("Scale", 1.6), ("Detail", 6.0), ("Roughness", 0.65))
    # A normal that wobbles leaves an edge between two tones the way a hand would.
    centered = add("ShaderNodeVectorMath", (0, blots.outputs["Color"]), (1, (0.5, 0.5, 0.5)), operation="SUBTRACT")
    wobble = add("ShaderNodeVectorMath", (0, centered.outputs[0]), ("Scale", 0.62), operation="SCALE")
    bent = add("ShaderNodeVectorMath", (0, place.outputs["Normal"]), (1, wobble.outputs[0]), operation="ADD")
    normal = add("ShaderNodeVectorMath", (0, bent.outputs[0]), operation="NORMALIZE")
    lit = add("ShaderNodeBsdfDiffuse", ("Color", (1, 1, 1, 1)), ("Normal", normal.outputs[0]))
    seen = add("ShaderNodeShaderToRGB", ("Shader", lit.outputs[0]))
    level = add("ShaderNodeRGBToBW", ("Color", seen.outputs["Color"]))
    dry = add("ShaderNodeMath", (0, hairs.outputs[0]), (1, 0.34), (2, -0.17), operation="MULTIPLY_ADD")
    tone = add("ShaderNodeMath", (0, level.outputs[0]), (1, dry.outputs[0]), operation="ADD")
    ramp = add("ShaderNodeValToRGB", (0, tone.outputs[0]))
    steps = [(0.0, shade(color, depth)), (0.36, shade(color, depth)), (0.43, color), (0.8, color), (0.9, sunlit(color, light))]
    band = ramp.color_ramp
    while len(band.elements) < len(steps):
        band.elements.new(1)
    for element, (at, step) in zip(band.elements, steps):
        element.position = at
        element.color = (*rgb(step), 1)
    # Thicker here, thinner there.
    body = add("ShaderNodeMath", (0, blots.outputs[0]), (1, 0.36), (2, 0.83), operation="MULTIPLY_ADD")
    streak = add("ShaderNodeMath", (0, hairs.outputs[0]), (1, 0.2), (2, -0.1), operation="MULTIPLY_ADD")
    weight = add("ShaderNodeMath", (0, body.outputs[0]), (1, streak.outputs[0]), operation="ADD")
    worn = add("ShaderNodeVectorMath", (0, ramp.outputs[0]), ("Scale", weight.outputs[0]), operation="SCALE")
    glow = add("ShaderNodeEmission", ("Color", worn.outputs[0]))
    add("ShaderNodeOutputMaterial", ("Surface", glow.outputs[0]))
    return material


def flat(color, name, is_shell=False):
    """One color whatever the light does: ink, or a touch of white."""
    if name in paints:
        return paints[name]
    material = paints[name] = bpy.data.materials.new(name)
    if not material.node_tree:
        material.use_nodes = True
    material.use_backface_culling = is_shell
    nodes = material.node_tree.nodes
    nodes.clear()
    surface = nodes.new("ShaderNodeEmission")
    surface.inputs["Color"].default_value = (*rgb(color), 1)
    material.node_tree.links.new(surface.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    return material


# ---------- Shapes ----------

parts = []


def put(mesh, color, at=(0, 0, 0), turn=(0, 0, 0), ink=1.0, name="Part", has_lines=True, **tones):
    """`ink` is how thick the line around it is, and 0 for something that is drawn on another thing."""
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    part = bpy.data.objects.new(name, mesh)
    part.location = at
    part.rotation_euler = [math.radians(angle) for angle in turn]
    mesh.materials.append(color if isinstance(color, bpy.types.Material) else paint(color, **tones))
    bpy.data.collections["Figure" if ink and has_lines else "Details"].objects.link(part)
    part["ink"] = float(ink)
    parts.append(part)
    return part


def finish(shape):
    bmesh.ops.recalc_face_normals(shape, faces=shape.faces)
    mesh = bpy.data.meshes.new("Shape")
    shape.to_mesh(mesh)
    shape.free()
    return mesh


def loft(loops, is_ring=False):
    """Skin over a row of loops with as many points each. Closed at both ends, or all the way around."""
    shape = bmesh.new()
    rows = [[shape.verts.new(point) for point in loop] for loop in loops]
    count = len(rows[0])
    for a, b in zip(rows, rows[1:] + rows[:1] if is_ring else rows[1:]):
        for i in range(count):
            shape.faces.new((a[i], a[(i + 1) % count], b[(i + 1) % count], b[i]))
    if not is_ring:
        shape.faces.new(rows[0])
        shape.faces.new(rows[-1])
    return finish(shape)


def ball(size, color, at, turn=(0, 0, 0), **look):
    shape = bmesh.new()
    bmesh.ops.create_uvsphere(shape, u_segments=40, v_segments=24, radius=1)
    bmesh.ops.scale(shape, vec=(size,) * 3 if isinstance(size, (int, float)) else size, verts=shape.verts)
    return put(finish(shape), color, at, turn, **look)


def box(size, color, at, turn=(0, 0, 0), soft=0.06, **look):
    shape = bmesh.new()
    bmesh.ops.create_cube(shape, size=1)
    bmesh.ops.scale(shape, vec=size, verts=shape.verts)
    bmesh.ops.bevel(shape, geom=shape.edges[:], offset=min(soft, min(size) * 0.49), segments=6, profile=0.5, affect="EDGES")
    return put(finish(shape), color, at, turn, **look)


def rounded(profile, times=3):
    """Cuts the corners of a line, again and again. Both ends stay where they are."""
    for _ in range(times):
        cut = [profile[0]]
        for (ax, ay), (bx, by) in zip(profile, profile[1:]):
            cut += [(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25), (ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75)]
        profile = [*cut, profile[-1]]
    return profile


def lathe(profile, color, at=(0, 0, 0), turn=(0, 0, 0), times=2, ribs=0, wave=0.0, steps=96, **look):
    """Turned around the z axis, from (radius, height) to (radius, height). `ribs` as on a pressed glass."""
    loops = []
    for radius, height in rounded(profile, times):
        loop = []
        for i in range(steps):
            angle = i / steps * math.tau
            r = max(radius, 0.001) * (1 + (0.012 * math.cos(ribs * angle) if ribs else 0))
            loop.append((r * math.cos(angle), r * math.sin(angle), height + wave * math.sin(3 * angle + 0.6)))
        loops.append(loop)
    return put(loft(loops), color, at, turn, **look)


def torus(radius, thickness, color, at, turn=(0, 0, 0), arc=None, **look):
    points = []
    for i in range(12):
        angle = i / 12 * math.tau
        points.append((radius + thickness * math.cos(angle), thickness * math.sin(angle)))
    loops = [[(r * math.cos(a), r * math.sin(a), z) for r, z in points] for a in (i / 64 * math.tau for i in range(64))]
    return put(loft(loops, is_ring=True), color, at, turn, **look)


def through(points, density=8):
    """A smooth line through all of these."""
    points = [Vector(point) for point in points]
    ends = [points[0] * 2 - points[1], *points, points[-1] * 2 - points[-2]]
    line = []
    for a, b, c, d in zip(ends, ends[1:], ends[2:], ends[3:]):
        for i in range(density):
            t = i / density
            line.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return [*line, points[-1]]


def tube(points, radius, color, width=1.0, side=(0, 0, 1), density=8, **look):
    """Along a line. `radius` may be a list, spread over its length, and `width` makes a band of it, wide towards `side`."""
    line = through(points, density) if density > 1 else [Vector(point) for point in points]
    radii = radius if isinstance(radius, (list, tuple)) else [radius, radius]
    loops = []

    def ring(center, along, r):
        across = along.cross(Vector(side))
        across = across.normalized() if across.length > 1e-4 else along.orthogonal().normalized()
        wide = across.cross(along).normalized()
        loops.append([center + across * r * math.cos(a) + wide * r * width * math.sin(a) for a in (i / 16 * math.tau for i in range(16))])

    for i, point in enumerate(line):
        along = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        at = i / (len(line) - 1) * (len(radii) - 1)
        low = min(int(at), len(radii) - 2)
        r = max(radii[low] + (radii[low + 1] - radii[low]) * (at - low), 0.002)
        # Both ends are round.
        if i == 0:
            for bend in (1.45, 1.0, 0.5):
                ring(point - along * r * math.sin(bend), along, r * math.cos(bend))
        ring(point, along, r)
        if i == len(line) - 1:
            for bend in (0.5, 1.0, 1.45):
                ring(point + along * r * math.sin(bend), along, r * math.cos(bend))
    return put(loft(loops), color, **look)


def slab(outline, thick, color, at=(0, 0, 0), turn=(0, 0, 0), soft=0.03, **look):
    """Cut from a board: an outline as seen from the front, (x, z), and how thick the board is."""
    shape = bmesh.new()
    front = shape.faces.new([shape.verts.new((x, -thick / 2, z)) for x, z in outline])
    back = bmesh.ops.extrude_face_region(shape, geom=[front])["geom"]
    bmesh.ops.translate(shape, vec=(0, thick, 0), verts=[v for v in back if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(shape, faces=shape.faces)
    rims = [edge for edge in shape.edges if sum(len(face.verts) > 4 for face in edge.link_faces) == 1]
    bmesh.ops.bevel(shape, geom=rims, offset=soft, segments=4, profile=0.5, affect="EDGES")
    return put(finish(shape), color, at, turn, **look)


def corners(points, times=3):
    """The same line as a closed one, with all of its corners cut."""
    for _ in range(times):
        points = [
            (a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t) for a, b in zip(points, points[1:] + points[:1]) for t in (0.2, 0.8)
        ]
    return points


def stroke(points, width=0.02, color=INK, **look):
    """Drawn on with a fine brush, thin where it starts and where it ends."""
    return tube(points, [width * 0.35, width, width, width * 0.35], flat(color, f"Stroke {color}"), ink=0, name="Stroke", **look)


WHITE = "#fffaf0"


def gleam(points, width=0.035):
    """A touch of white, as painters put it on porcelain and metal."""
    return stroke(points, width, WHITE)


# ---------- Figures: the front is at -y for whatever has a face, and at -x for whatever has wheels ----------

BRASS, STRAW, CREAM, WOOD, DARK, RED = "#cf9a45", "#e8c67a", "#f6e6c2", "#b87a40", "#6b3d22", "#c23a2a"
STEEL = "#cbc8c0"


def robot():
    shell = "#D96B27"
    for x in (-0.24, 0.24):
        lathe([(0, 0.12), (0.12, 0.12), (0.12, 0.46), (0, 0.46)], BRASS, at=(x, 0, 0))
        box((0.36, 0.5, 0.2), DARK, (x, -0.06, 0.1), soft=0.09)
    box((0.88, 0.68, 0.7), shell, (0, 0, 0.72), soft=0.19)
    box((0.5, 0.08, 0.36), CREAM, (0, -0.34, 0.74), soft=0.1, ink=0.6)
    lathe([(0, 0), (0.1, 0), (0.1, 0.05), (0, 0.06)], RED, at=(0.0, -0.37, 0.76), turn=(90, 0, 0), ink=0.5)
    for x in (-0.17, 0.17):
        ball(0.028, BRASS, (x, -0.385, 0.64), ink=0.3)
    lathe([(0, 1.0), (0.17, 1.0), (0.17, 1.14), (0, 1.14)], BRASS)
    # Left hand down, right hand up with the lantern.
    tube([(0.4, 0, 0.9), (0.6, -0.02, 0.76), (0.62, -0.12, 0.56)], 0.085, BRASS)
    ball(0.13, shell, (0.62, -0.15, 0.5))
    tube([(-0.4, 0, 0.9), (-0.62, -0.1, 0.8), (-0.72, -0.34, 0.82)], 0.085, BRASS)
    lantern = (-0.74, -0.44)
    tube([(lantern[0] - 0.12, lantern[1], 0.56), (lantern[0] - 0.1, lantern[1], 0.72), (lantern[0], lantern[1], 0.79), (lantern[0] + 0.1, lantern[1], 0.72), (lantern[0] + 0.12, lantern[1], 0.56)], 0.02, DARK, ink=0.5)
    ball(0.13, shell, (-0.74, -0.42, 0.82))
    lathe([(0, 0.16), (0.19, 0.16), (0.19, 0.24), (0, 0.24)], DARK, at=(*lantern, 0), ink=0.8)
    lathe([(0, 0.22), (0.14, 0.22), (0.17, 0.36), (0.14, 0.5), (0, 0.5)], "#ffd04f", at=(*lantern, 0), depth=0.2, ink=0.8)
    lathe([(0, 0.48), (0.19, 0.48), (0.17, 0.54), (0.06, 0.62), (0, 0.62)], DARK, at=(*lantern, 0), ink=0.8)
    gleam([(lantern[0] - 0.03, lantern[1] - 0.165, 0.42), (lantern[0] - 0.04, lantern[1] - 0.17, 0.32)], 0.022)
    # The head is as large as the rest.
    box((1.12, 0.9, 0.78), shell, (0, 0, 1.46), soft=0.26)
    box((0.86, 0.12, 0.5), CREAM, (0, -0.42, 1.4), soft=0.18, ink=0.7)
    for x in (-0.21, 0.21):
        lathe([(0, 0), (0.17, 0), (0.17, 0.05), (0, 0.05)], BRASS, at=(x, -0.46, 1.42), turn=(90, 0, 0), ink=0.7)
        ball((0.135, 0.06, 0.135), "#ffd23f", (x, -0.51, 1.42), depth=0.08, ink=0.45)
        ball((0.062, 0.03, 0.08), flat(INK, "Ink"), (x - 0.012, -0.565, 1.42), ink=0)
        ball(0.028, flat(WHITE, "White"), (x - 0.04, -0.59, 1.455), ink=0)
        ball((0.06, 0.02, 0.036), "#ef9a72", (x * 1.62, -0.475, 1.26), ink=0)
        lathe([(0, 0), (0.17, 0), (0.17, 0.12), (0.08, 0.15), (0, 0.15)], BRASS, at=(math.copysign(0.53, x), 0, 1.44), turn=(0, math.copysign(90, x), 0))
    stroke([(-0.11, -0.49, 1.27), (-0.06, -0.495, 1.235), (0, -0.495, 1.222), (0.06, -0.495, 1.235), (0.11, -0.49, 1.27)], 0.02)
    tube([(0.58, -0.02, 1.86), (0.61, -0.16, 1.44), (0.44, -0.36, 1.11), (0, -0.45, 1.01), (-0.44, -0.36, 1.11), (-0.61, -0.16, 1.44), (-0.58, -0.02, 1.86)], 0.035, RED, ink=0.6)
    # Pushed back, to see from under it.
    first, hat = len(parts), lambda r: 0.74 - r * 0.78
    lathe([(0, hat(0)), (0.05, hat(0.03)), (0.88, hat(0.88)), (0.9, hat(0.97)), (0.83, hat(0.97)), (0, hat(0.4))], STRAW, times=2)
    for r in (0.18, 0.36, 0.54, 0.72):
        torus(r, 0.011, flat("#a9762f", "Straw"), (0, 0, hat(r) + 0.006), ink=0)
    bpy.context.view_layer.update()
    for part in parts[first:]:
        part.matrix_world = Matrix.Translation((0, 0.16, 1.72)) @ Matrix.Rotation(math.radians(-24), 4, "X") @ part.matrix_world


def cub():
    red, saddle, rubber = "#C9332B", "#7d4727", "#5a3c30"
    for x in (-0.76, 0.7):
        torus(0.3, 0.125, rubber, (x, 0, 0.42), (90, 0, 0))
        lathe([(0, -0.07), (0.24, -0.07), (0.24, 0.07), (0, 0.07)], CREAM, at=(x, 0, 0.42), turn=(90, 0, 0), ink=0.6)
        lathe([(0, -0.13), (0.1, -0.13), (0.1, 0.13), (0, 0.13)], STEEL, at=(x, 0, 0.42), turn=(90, 0, 0), ink=0.6)
    arc = lambda x, radius, start, end: [(x + radius * math.cos(math.radians(a)), 0, 0.42 + radius * math.sin(math.radians(a))) for a in np.linspace(start, end, 7)]
    tube(arc(0.7, 0.47, -5, 165), [0.05, 0.07, 0.07, 0.06], red, width=2.6, side=(0, 1, 0))
    for y in (-0.17, 0.17):
        tube([(-0.76, y, 0.42), (-0.66, y, 0.8), (-0.56, y * 0.7, 1.1)], 0.042, STEEL, ink=0.7)
    tube(arc(-0.76, 0.47, 25, 185), [0.06, 0.07, 0.07, 0.05], red, width=2.5, side=(0, 1, 0))
    # Engine and exhaust below, then the one bent beam that everything sits on.
    ball((0.24, 0.17, 0.19), STEEL, (0.02, 0, 0.44))
    for z in (0.38, 0.45, 0.52):
        stroke([(-0.12, -0.15, z), (0.02, -0.18, z), (0.16, -0.14, z)], 0.012)
    tube([(0.08, -0.16, 0.3), (0.4, -0.24, 0.26), (1.05, -0.26, 0.34)], [0.045, 0.06, 0.085, 0.085], STEEL)
    tube([(-0.5, 0, 1.08), (-0.22, 0, 0.74), (0.12, 0, 0.64), (0.5, 0, 0.8)], [0.15, 0.14, 0.15, 0.2], red)
    ball((0.52, 0.27, 0.25), red, (0.5, 0, 0.84), turn=(0, -6, 0))
    ball((0.24, 0.05, 0.13), CREAM, (0.42, -0.245, 0.8), turn=(0, -6, 0), ink=0.6)
    box((0.86, 0.42, 0.2), saddle, (0.36, 0, 1.12), (0, -5, 0), soft=0.1)
    ball((0.08, 0.1, 0.07), "#f08a3c", (1.02, 0, 0.9), ink=0.7)
    # The shield in front of the legs, cream like on every old Cub.
    shield = corners([(-0.4, 1.12), (0.4, 1.12), (0.46, 0.66), (0.34, 0.3), (-0.34, 0.3), (-0.46, 0.66)], 3)
    part = slab(shield, 0.09, CREAM, soft=0.04)
    part.rotation_euler = (0, 0, math.radians(90))
    part.rotation_euler = (Matrix.Rotation(math.radians(20), 3, "Y") @ part.rotation_euler.to_matrix()).to_euler()
    part.location = (-0.52, 0, 0.2)
    # Face: one big lamp under the handlebar.
    ball((0.24, 0.24, 0.23), red, (-0.62, 0, 1.24))
    lathe([(0, 0), (0.2, 0), (0.215, 0.04), (0.2, 0.08), (0, 0.08)], STEEL, at=(-0.78, 0, 1.26), turn=(0, -90, 0), ink=0.8)
    ball((0.07, 0.17, 0.17), "#ffe08a", (-0.85, 0, 1.26), depth=0.2, ink=0.5)
    gleam([(-0.915, -0.07, 1.34), (-0.915, -0.1, 1.27)], 0.026)
    tube([(-0.44, -0.46, 1.5), (-0.52, -0.2, 1.42), (-0.55, 0, 1.4), (-0.52, 0.2, 1.42), (-0.44, 0.46, 1.5)], 0.04, STEEL, ink=0.7)
    for y in (-1, 1):
        tube([(-0.48, y * 0.34, 1.465), (-0.41, y * 0.56, 1.53)], 0.062, saddle)
        ball((0.05, 0.055, 0.055), "#f08a3c", (-0.72, y * 0.27, 1.36), ink=0.6)
    gleam([(0.2, -0.24, 0.99), (0.46, -0.275, 1.0), (0.72, -0.24, 0.99)], 0.02)


def pho():
    blue, white = "#2469B3", "#fbf4e6"
    outside = [(0.0, 0.0), (0.42, 0.0), (0.45, 0.1), (0.52, 0.14), (0.88, 0.4), (1.05, 0.78), (1.1, 0.96)]
    lathe([*outside, (1.04, 0.97), (0.97, 0.8), (0.0, 0.7)], white, depth=0.24, times=3)
    line = rounded(outside, 3)
    radius_at = lambda z: next(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) for a, b in zip(line, line[1:]) if a[1] <= z <= b[1] and b[1] > a[1])
    for z, thickness in ((0.9, 0.035), (0.79, 0.016), (0.09, 0.022)):
        torus(radius_at(z) - 0.004, thickness, blue, (0, 0, z), ink=0)
    # Petals and dots, as quick as a potter in Bát Tràng puts them on.
    for i in range(16):
        angle = i / 16 * math.tau
        r, spin = radius_at(0.55), math.degrees(angle)
        ball((0.018, 0.075, 0.14), blue, (r * math.cos(angle), r * math.sin(angle), 0.55), (0, 38, spin), ink=0)
        angle += math.tau / 32
        r = radius_at(0.68)
        ball((0.018, 0.034, 0.034), blue, (r * math.cos(angle), r * math.sin(angle), 0.68), (0, 24, math.degrees(angle)), ink=0)
    soup = 0.84
    lathe([(0, soup - 0.06), (0.99, soup - 0.06), (0.99, soup), (0, soup + 0.01)], "#eab049", ink=0.5, depth=0.35)
    # Three helpings of noodles, each laid down in one turn of the ladle.
    for x, y, start, rise in ((0.1, 0.2, 150, 0.0), (-0.5, 0.05, 80, 0.02), (-0.2, -0.3, 195, 0.05)):
        for i in range(5):
            reach = 0.14 + i * 0.068
            points = [(x + reach * 1.25 * math.cos(math.radians(a)), y + reach * math.sin(math.radians(a)), soup + 0.02 + rise + 0.05 * math.sin(math.radians(a - start) * 0.78)) for a in np.linspace(start, start + 230, 8)]
            tube(points, 0.036, "#fdf0cd", ink=0.38, depth=0.3, has_lines=False)
    for at, turn, size in (((0.42, -0.3, soup + 0.13), (8, -10, 24), 1.0), ((0.5, 0.12, soup + 0.16), (-6, -14, -20), 0.9)):
        outline = [(math.cos(a) * 0.36 * size * (1 + 0.07 * math.sin(3 * a)), math.sin(a) * 0.24 * size * (1 + 0.1 * math.cos(2 * a))) for a in (i / 36 * math.tau for i in range(36))]
        slab(outline, 0.06, "#b4583f", at, (turn[0] - 90, turn[1], turn[2]), soft=0.025, ink=0.7)
        stroke([(at[0] - 0.2 * size, at[1] + 0.02, at[2] + 0.055), (at[0], at[1] + 0.06, at[2] + 0.045), (at[0] + 0.2 * size, at[1] + 0.03, at[2] + 0.02)], 0.022, "#eab99b")
    leaf = corners([(-0.2, 0), (-0.06, 0.1), (0.12, 0.08), (0.24, 0), (0.12, -0.08), (-0.06, -0.1)], 2)
    for x, y, spin, tilt in ((-0.32, -0.42, 20, 12), (-0.1, -0.5, -35, -8), (-0.18, -0.18, 75, 6), (0.12, 0.34, 10, 0)):
        slab(leaf, 0.035, "#4f9a3f", (x, y, soup + 0.17), (-90 + tilt, 0, spin), soft=0.014, ink=0.6)
        along = Matrix.Rotation(math.radians(spin), 3, "Z") @ Vector((0.13, 0, 0))
        stroke([(x - along.x, y - along.y, soup + 0.195), (x + along.x, y + along.y, soup + 0.195)], 0.011, "#2c6330")
    for x, y in ((0.12, -0.62), (0.7, -0.36), (-0.62, -0.2), (-0.5, 0.2), (0.3, -0.05)):
        torus(0.052, 0.022, "#86bb4c", (x, y, soup + 0.16 if abs(x) < 0.4 else soup + 0.04), (12, 8, 0), ink=0.4)
    for shift, drop in ((0.0, 0.0), (0.13, 0.02)):
        a, b = Vector((-1.36, 0.02 + shift, 1.08 - drop)), Vector((1.24, 0.5 + shift * 1.6, 1.06))
        tube([a, a.lerp(b, 0.5), b], [0.032, 0.05, 0.058], WOOD, density=2)
        tube([a.lerp(b, 0.86), b], 0.062, RED, density=2, ink=0.8)
    # Steam: two ribbons that sway the same way and get thin towards the top.
    for x, y, low, size in ((-0.3, 0.2, 1.2, 0.86), (0.16, 0.3, 1.22, 1.12)):
        points = [(x + 0.11 * size * math.sin(t * 7.4), y, low + size * t) for t in np.linspace(0, 1, 13)]
        tube(points, [0.02, 0.06, 0.082, 0.08, 0.07, 0.05, 0.022], "#fffaf0", depth=0.1, ink=0.45, has_lines=False)


def phin():
    coffee, milk, glass = "#633C22", "#f4dca8", "#dfe7dd"
    side = lambda z: 0.5 + z * 0.13
    layers = (
        ([(0, 0), (side(0) - 0.02, 0), (side(0.1), 0.12), (0, 0.13)], glass, 0.3, 0),
        ([(0, 0.1), (side(0.1), 0.1), (side(0.42), 0.44), (0, 0.44)], milk, 0.35, 0.0),
        ([(0, 0.4), (side(0.4), 0.42), (side(0.92), 0.92), (0, 0.92)], coffee, 0.5, 0.02),
        ([(0, 0.9), (side(0.9), 0.9), (side(1.12), 1.12), (0, 1.12)], glass, 0.3, 0),
    )
    for profile, color, depth, wave in layers:
        lathe(profile, color, times=1, ribs=20, wave=wave, steps=240, depth=depth, ink=0.8)
    view = math.radians(-90 + 28)
    for angle, z, spin in ((-0.62, 0.8, 14), (-0.02, 0.86, -12), (0.56, 0.78, 20), (0.26, 0.6, 38)):
        r = side(z) - 0.065
        at = (r * math.cos(view + angle), r * math.sin(view + angle), z)
        box((0.2, 0.22, 0.21), "#f3e3cc", at, (spin, spin * 0.5, math.degrees(view + angle)), soft=0.07, ink=0.55, depth=0.35)
    steel = "#d3d0c8"
    lathe([(0, 1.1), (0.7, 1.1), (0.76, 1.16), (0.7, 1.2), (0, 1.2)], steel)
    lathe([(0, 1.18), (0.5, 1.18), (0.5, 1.26), (0.47, 1.3), (0.49, 1.74), (0, 1.74)], steel)
    lathe([(0, 1.72), (0.55, 1.72), (0.56, 1.8), (0.44, 1.87), (0, 1.9)], steel)
    lathe([(0, 1.86), (0.07, 1.86), (0.06, 1.93), (0, 1.95)], steel, ink=0.8)
    ball((0.12, 0.12, 0.085), DARK, (0, 0, 2.0))
    for z in (1.36, 1.66):
        torus(0.483 if z > 1.5 else 0.478, 0.012, flat("#8d837c", "Groove"), (0, 0, z), ink=0)
    on = lambda r, angle, z: (r * math.cos(view + angle), r * math.sin(view + angle), z)
    gleam([on(0.5, -0.6, 1.62), on(0.495, -0.6, 1.44)], 0.045)
    gleam([on(0.5, -0.36, 1.62), on(0.495, -0.36, 1.54)], 0.026)
    gleam([on(0.5, -1.1, 1.85), on(0.46, -0.7, 1.865), on(0.46, -0.3, 1.865)], 0.022)
    gleam([on(0.7, -0.95, 1.205), on(0.7, -0.65, 1.205), on(0.7, -0.35, 1.205)], 0.02)
    # The ribs that are pressed into every coffee glass.
    for i in range(9):
        angle = -1.24 + i * 0.31
        stroke([on(side(1.0) + 0.012, angle, 1.0), on(side(0.55) + 0.012, angle, 0.55), on(side(0.14) + 0.01, angle, 0.14)], 0.013, "#b98a63")
    gleam([on(side(0.7) + 0.04, -0.95, 0.88), on(side(0.5) + 0.04, -0.95, 0.55), on(side(0.2) + 0.03, -0.95, 0.2)], 0.034)


def dragon():
    gold, belly, jade = "#D4941A", "#f8e0a0", "#1f9068"
    # The tail comes around from behind and ends in a flame of jade.
    tail = [(0.1, 0.5, 0.26), (0.72, 0.46, 0.22), (1.06, 0.02, 0.19), (0.94, -0.5, 0.17), (0.5, -0.86, 0.16)]
    for tip, size in (((-0.02, -1.0, 0.44), 0.13), ((0.04, -1.08, 0.2), 0.12), ((0.24, -0.94, 0.5), 0.1)):
        tube([(0.52, -0.86, 0.17), (0.26, -0.98, 0.18), tip], [0.09, size, 0.012], jade, ink=0.8)
    tube(tail, [0.3, 0.27, 0.22, 0.17, 0.12], gold)
    ball((0.6, 0.54, 0.62), gold, (0, 0.06, 0.58))
    ball((0.45, 0.4, 0.5), belly, (0, -0.13, 0.55), depth=0.35, ink=0.5)
    for z, reach in ((0.36, 0.27), (0.54, 0.31), (0.72, 0.28)):
        depth = lambda x: -0.13 - 0.405 * math.sqrt(max(1 - (x / 0.45) ** 2 - ((z - 0.55) / 0.5) ** 2, 0))
        stroke([(x, depth(x), z - 0.03 * (1 - (x / reach) ** 2)) for x in np.linspace(-reach, reach, 7)], 0.016, "#c98f35")
    for x in (-1, 1):
        ball((0.2, 0.3, 0.17), gold, (x * 0.38, -0.44, 0.16), turn=(0, 0, -x * 14))
        for toe in (-0.1, 0, 0.1):
            ball((0.045, 0.06, 0.045), belly, (x * 0.38 - x * 0.07 + toe, -0.71 + abs(toe) * 0.3, 0.12), ink=0.5)
    # Mane first, then the head in front of it.
    head = Vector((0, -0.08, 1.42))
    for angle, size in ((-108, 0.8), (-78, 0.95), (-48, 1.0), (-18, 1.0), (14, 1.02), (46, 1.0), (76, 0.95), (106, 0.8)):
        out = Vector((math.sin(math.radians(angle)), 0, math.cos(math.radians(angle))))
        bend = Vector((out.z, 0, -out.x)) * (0.16 if angle > 0 else -0.16)
        base = head + Vector((0, 0.24, 0.02))
        tube([base + out * 0.36, base + out * 0.62 * size + bend * 0.4, base + out * 0.84 * size + bend * 1.7], [0.2, 0.16, 0.012], jade, ink=0.9)
    for x in (-1, 1):
        tube([(x * 0.2, -0.24, 1.84), (x * 0.27, -0.24, 2.04), (x * 0.4, -0.22, 2.2)], [0.085, 0.07, 0.03], CREAM)
        tube([(x * 0.26, -0.24, 2.0), (x * 0.17, -0.26, 2.14)], [0.055, 0.025], CREAM, ink=0.8)
        tube([(x * 0.5, 0.0, 1.5), (x * 0.7, 0.02, 1.58), (x * 0.86, 0.04, 1.5)], [0.09, 0.12, 0.02], gold)
    ball((0.62, 0.54, 0.52), gold, head)
    ball((0.4, 0.28, 0.25), "#e8b344", (0, -0.52, 1.27), ink=0.8)
    for x in (-1, 1):
        ball((0.17, 0.09, 0.2), flat(WHITE, "White"), (x * 0.27, -0.54, 1.55), turn=(-8, 0, x * 16), ink=0.6)
        ball((0.105, 0.05, 0.135), flat("#3a2012", "Iris"), (x * 0.25, -0.612, 1.53), turn=(-8, 0, x * 14), ink=0)
        ball(0.042, flat(WHITE, "White"), (x * 0.25 - 0.045, -0.665, 1.6), ink=0)
        ball(0.02, flat(WHITE, "White"), (x * 0.25 + 0.035, -0.665, 1.49), ink=0)
        tube([(x * 0.13, -0.5, 1.8), (x * 0.28, -0.47, 1.86), (x * 0.43, -0.4, 1.8)], [0.02, 0.05, 0.015], jade, ink=0.5)
        ball((0.035, 0.02, 0.026), flat(INK, "Ink"), (x * 0.11, -0.785, 1.36), ink=0)
        ball((0.085, 0.03, 0.05), "#ec8c4c", (x * 0.45, -0.49, 1.32), turn=(0, 0, x * 38), ink=0)
        tube([(x * 0.3, -0.68, 1.27), (x * 0.52, -0.74, 1.18), (x * 0.66, -0.68, 1.32), (x * 0.8, -0.66, 1.28)], [0.03, 0.026, 0.02, 0.008], jade, ink=0.5)
        tube([(x * 0.46, -0.12, 0.88), (x * 0.44, -0.42, 0.82), (x * 0.2, -0.66, 0.82)], [0.13, 0.12, 0.11], gold)
    stroke([(-0.2, -0.745, 1.2), (-0.08, -0.79, 1.15), (0, -0.795, 1.17), (0.08, -0.79, 1.15), (0.2, -0.745, 1.2)], 0.02)
    # The pearl that every dragon looks after.
    ball(0.2, RED, (0, -0.74, 0.88))
    gleam([(-0.09, -0.9, 0.99), (-0.12, -0.9, 0.92)], 0.028)


def cyclo():
    cloth, seat, rubber = "#1F8A70", "#c4402f", "#5a3c30"
    wheels = ((-0.46, 0.56), (0.98, 0.0), (-0.46, -0.56))
    for x, y in wheels:
        torus(0.3, 0.085, rubber, (x, y, 0.39), (90, 0, 0))
        lathe([(0, -0.045), (0.25, -0.045), (0.25, 0.045), (0, 0.045)], CREAM, at=(x, y, 0.39), turn=(90, 0, 0), ink=0.6)
        lathe([(0, -0.1), (0.085, -0.1), (0.085, 0.1), (0, 0.1)], BRASS, at=(x, y, 0.39), turn=(90, 0, 0), ink=0.6)
    arc = [(0.98 + 0.46 * math.cos(math.radians(a)), 0, 0.39 + 0.46 * math.sin(math.radians(a))) for a in np.linspace(15, 165, 7)]
    tube(arc, [0.035, 0.045, 0.045, 0.035], cloth, width=2.6, side=(0, 1, 0))
    # Where the driver sits, behind the passenger.
    tube([(-0.1, 0, 0.44), (0.4, 0, 0.34), (0.98, 0, 0.39)], 0.055, BRASS)
    tube([(0.56, 0, 0.36), (0.6, 0, 0.7), (0.66, 0, 1.06)], 0.05, BRASS)
    tube([(0.62, 0, 0.8), (0.82, 0, 0.62), (0.98, 0, 0.39)], 0.04, BRASS, ink=0.8)
    lathe([(0, -0.03), (0.13, -0.03), (0.13, 0.03), (0, 0.03)], BRASS, at=(0.56, -0.12, 0.37), turn=(90, 0, 0), ink=0.7)
    ball((0.24, 0.16, 0.085), DARK, (0.7, 0, 1.12), turn=(0, -8, 0))
    tube([(0.12, -0.42, 1.02), (0.36, -0.44, 1.1), (0.4, 0, 1.1), (0.36, 0.44, 1.1), (0.12, 0.42, 1.02)], 0.04, BRASS, ink=0.8)
    # The seat: a tub of wood with red cushions.
    box((0.4, 0.62, 0.07), WOOD, (-1.02, 0, 0.32), (0, 10, 0), soft=0.03)
    tube([(-0.7, -0.2, 0.44), (-0.95, -0.2, 0.33)], 0.035, BRASS, density=2, ink=0.7)
    box((0.86, 0.84, 0.36), WOOD, (-0.36, 0, 0.62), soft=0.12)
    stroke([(-0.72, -0.425, 0.62), (-0.36, -0.43, 0.6), (0.0, -0.425, 0.62)], 0.014)
    box((0.24, 0.86, 0.72), WOOD, (0.06, 0, 1.0), (0, 10, 0), soft=0.1)
    box((0.7, 0.72, 0.2), seat, (-0.44, 0, 0.84), soft=0.1)
    box((0.2, 0.72, 0.56), seat, (-0.08, 0, 1.14), (0, 10, 0), soft=0.1)
    for y in (-0.44, 0.44):
        tube([(-0.76, y, 0.74), (-0.78, y, 0.98), (-0.62, y, 1.06), (-0.02, y, 1.06)], 0.05, BRASS)
        tube([(-0.5, y, 1.06), (-0.55, y, 1.3), (-0.56, y, 1.52)], 0.028, BRASS, ink=0.6)
    # The hood, a bent sheet of cloth over two hoops.
    curve = lambda a, grow: (-0.2 + (0.56 + grow) * math.cos(math.radians(a)), 1.12 + (0.82 + grow) * math.sin(math.radians(a)))
    outline = [curve(a, 0.0) for a in np.linspace(-8, 148, 26)] + [curve(a, -0.09) for a in np.linspace(148, -8, 26)]
    slab(outline, 1.06, cloth, soft=0.035)
    for y in (-0.545, 0.545):
        tube([(curve(a, -0.045)[0], y, curve(a, -0.045)[1]) for a in np.linspace(-8, 148, 12)], 0.05, CREAM, ink=0.7)
    front = curve(146, -0.05)
    for y in np.linspace(-0.44, 0.44, 6):
        ball((0.045, 0.09, 0.1), CREAM, (front[0] - 0.02, y, front[1] - 0.07), ink=0.6)


# ---------- Icons ----------


def sell_house():
    wood, roof = "#dba862", "#b93a2a"
    box((1.0, 0.8, 0.74), wood, (0, 0, 0.37), soft=0.05)
    slab([(-0.4, 0.7), (0.4, 0.7), (0, 1.16)], 1.0, wood, turn=(0, 0, 90), soft=0.02)
    for z in (0.2, 0.42):
        stroke([(-0.06, -0.405, z), (0.14, -0.408, z + 0.01), (0.34, -0.405, z)], 0.012, "#a06a30")
        stroke([(0.505, -0.3, z), (0.508, 0, z + 0.012), (0.505, 0.3, z)], 0.012, "#a06a30")
    box((0.3, 0.06, 0.48), DARK, (-0.24, -0.4, 0.26), soft=0.05, ink=0.7)
    ball(0.03, BRASS, (-0.15, -0.44, 0.26), ink=0.4)
    box((0.06, 0.3, 0.26), "#ffd777", (0.5, 0.02, 0.44), soft=0.03, ink=0.7, depth=0.2)
    stroke([(0.545, 0.02, 0.32), (0.545, 0.02, 0.56)], 0.016)
    stroke([(0.545, -0.12, 0.44), (0.545, 0.16, 0.44)], 0.016)
    pitch = math.radians(48)
    for face in (1, -1):
        place = lambda along, off: (face * -math.cos(pitch) * along, 1.28 - math.sin(pitch) * along + math.cos(pitch) * off)
        y, z = place(0.4, 0.0)
        box((1.32, 0.86, 0.1), roof, (0, y, z), (face * 48, 0, 0), soft=0.04)
        if face < 0:
            continue
        # Three rows of tiles, each over the next one, from below.
        for row, along in enumerate((0.7, 0.46, 0.22)):
            count = 6 - row % 2
            for i in range(count):
                y, z = place(along, 0.075)
                ball((0.118, 0.17, 0.04), roof, ((i - (count - 1) / 2) * 0.222, y, z), (48 - 6, 0, 0), ink=0.55)
    tube([(-0.68, 0, 1.3), (0, 0, 1.31), (0.68, 0, 1.3)], 0.085, "#cf5238")
    # The tag on its string, large enough to be read as one from far away.
    at = Vector((0.42, -0.74, 0.34))
    hook, hole = Vector((0.5, -0.62, 0.92)), at + Vector((0.03, -0.075, 0.21))
    ball(0.035, BRASS, hook + Vector((0, -0.04, 0)), ink=0.5)
    for bulge in (-0.075, 0.075):
        tube([hook + Vector((0, -0.05, 0)), hook.lerp(hole, 0.5) + Vector((bulge, -0.06, 0)), hole], 0.017, CREAM, ink=0.45, has_lines=False)
    slab(corners([(-0.26, -0.36), (0, -0.36), (0.26, -0.36), (0.26, 0), (0.26, 0.18), (0.12, 0.36), (-0.12, 0.36), (-0.26, 0.18), (-0.26, 0)], 2), 0.09, "#edb23c", at, (0, -8, 12), soft=0.03)
    ball((0.045, 0.02, 0.045), flat(INK, "Ink"), at + Vector((0.03, -0.055, 0.21)), ink=0)
    for z, reach in ((0.0, 0.13), (-0.13, 0.09)):
        stroke([at + Vector((-reach, -0.075 - 0.01, z)), at + Vector((reach, -0.045 + 0.01, z + 0.02))], 0.024, "#8a5a1c")


def disc(tilt):
    """What lies flat is turned towards the viewer. Returns how to get from there to here."""
    turn = Matrix.Rotation(math.radians(tilt), 4, "X")

    def settle(first):
        bpy.context.view_layer.update()
        for part in parts[first:]:
            part.matrix_world = turn @ part.matrix_world

    return settle


def mortgage_seal():
    wax = "#b52a22"
    chance = random.Random(11)
    bumps = [(chance.uniform(0.012, 0.03), n, chance.uniform(0, math.tau)) for n in (2, 3, 5, 7)]
    edge = lambda a: 1 + sum(size * math.sin(n * a + phase) for size, n, phase in bumps)
    profile = rounded([(0, 0), (0.9, 0), (1.04, 0.1), (0.98, 0.27), (0.8, 0.3), (0.74, 0.18), (0.68, 0.15), (0, 0.15)], 3)
    loops = []
    for radius, height in profile:
        # The stamp in the middle is round, only the wax around it has run.
        loops.append([(max(radius, 0.001) * (edge(a) if radius > 0.76 else 1) * math.cos(a), max(radius, 0.001) * (edge(a) if radius > 0.76 else 1) * math.sin(a), height) for a in (i / 120 * math.tau for i in range(120))])
    settle = disc(46)
    put(loft(loops), wax, name="Wax")
    torus(0.66, 0.018, flat("#7c1812", "Wax line"), (0, 0, 0.152), ink=0)
    turn = Matrix.Rotation(math.radians(38), 3, "Z")
    on = lambda x, y, z=0.24: tuple(turn @ Vector((x, y, z)))
    gold = "#e6ae44"
    tube([on(0.52, 0), on(0.1, 0), on(-0.16, 0)], 0.068, gold, density=2)
    for x, reach in ((0.46, 0.25), (0.29, 0.19)):
        tube([on(x, -0.02), on(x, -reach)], 0.062, gold, density=2)
    torus(0.19, 0.075, gold, on(-0.34, 0))
    tube([on(-0.1, -0.09), on(-0.1, 0.09)], 0.055, gold, density=2, ink=0.8)
    gleam([on(-0.5, 0.1, 0.315), on(-0.42, 0.18, 0.32), on(-0.3, 0.2, 0.32)], 0.024)
    gleam([on(0.05, 0.02, 0.315), on(0.36, 0.02, 0.315)], 0.018)
    gleam([(-0.86, 0.2, 0.315), (-0.74, 0.5, 0.32), (-0.5, 0.74, 0.315)], 0.034)
    settle(0)


def gold_coin():
    gold, rim = "#e2a632", "#edb945"
    count = 160

    def loop(size, height, is_square):
        points = []
        for i in range(count):
            a = i / count * math.tau
            x, y = math.cos(a), math.sin(a)
            # A square with corners that many hands have worn down.
            reach = size / (abs(x) ** 9 + abs(y) ** 9) ** (1 / 9) if is_square else size
            points.append((x * reach, y * reach, height))
        return points

    ring = lambda steps, color, **look: put(loft([loop(*step) for step in steps], is_ring=True), color, name="Coin", **look)
    settle = disc(56)
    ring([(0.33, 0.0, True), (0.33, 0.13, True), (0.5, 0.14, False), (0.96, 0.14, False), (0.97, 0.0, False)], gold)
    ring([(0.84, 0.1, False), (0.85, 0.2, False), (0.89, 0.23, False), (0.98, 0.23, False), (1.03, 0.19, False), (1.04, 0.0, False), (0.98, -0.04, False), (0.84, -0.04, False)], rim)
    ring([(0.28, 0.0, True), (0.28, 0.2, True), (0.31, 0.22, True), (0.36, 0.22, True), (0.39, 0.19, True), (0.39, 0.0, True)], rim)
    # Where an old coin has its four characters: only a trace of them is left.
    for angle in (0, 90, 180, 270):
        turn = Matrix.Rotation(math.radians(angle), 3, "Z")
        on = lambda x, y: tuple(turn @ Vector((x, y, 0.15)))
        tube([on(-0.13, 0.7), on(0, 0.735), on(0.13, 0.7)], 0.03, rim, ink=0.55)
        tube([on(0, 0.72), on(0, 0.54)], 0.03, rim, density=2, ink=0.55)
        tube([on(-0.1, 0.58), on(0.1, 0.58)], 0.026, rim, density=2, ink=0.55)
    gleam([(0.94 * math.cos(math.radians(a)), 0.94 * math.sin(math.radians(a)), 0.25) for a in (168, 150, 132, 114)], 0.036)
    gleam([(0.94 * math.cos(math.radians(a)), 0.94 * math.sin(math.radians(a)), 0.25) for a in (100, 92)], 0.03)
    settle(0)


def warning_pin():
    wood = "#7a4a29"
    triangle = lambda size: corners([(-size, -size * 0.62), (size, -size * 0.62), (0, size * 1.12)], 4)
    slab(triangle(1.16), 0.26, "#c8372a", (0, 0, 0.72), soft=0.08)
    slab(triangle(0.8), 0.1, wood, (0, -0.13, 0.7), soft=0.03, ink=0.7)
    slab(corners([(-0.17, 0.32), (0.17, 0.32), (0.09, -0.3), (-0.09, -0.3)], 3), 0.12, "#fff1cf", (0, -0.2, 0.92), soft=0.04, ink=0.8, depth=0.2)
    ball((0.14, 0.07, 0.14), "#fff1cf", (0, -0.21, 0.41), ink=0.8, depth=0.2)
    gleam([(-0.8, -0.15, 0.3), (-0.58, -0.15, 0.68)], 0.034)
    gleam([(-0.5, -0.15, 0.82), (-0.45, -0.15, 0.91)], 0.03)


#: How to draw it, where to, from which side the camera looks, and whether it stands at the lower edge.
FIGURES = {
    "robot": (robot, "avatars", 28, True),
    "cub": (cub, "avatars", -34, True),
    "pho": (pho, "avatars", 14, True),
    "phin": (phin, "avatars", 28, True),
    "dragon": (dragon, "avatars", 24, True),
    "cyclo": (cyclo, "avatars", -40, True),
    "sell-house": (sell_house, "icons", 30, False),
    "mortgage-seal": (mortgage_seal, "icons", 0, False),
    "gold-coin": (gold_coin, "icons", -12, False),
    "warning-pin": (warning_pin, "icons", 16, False),
}

# ---------- Studio ----------

#: How far from above the camera looks, in degrees, and how much of the picture stays empty on each side.
TILT, MARGIN = 26, 0.05
#: In pixels: the line around everything, and those inside of it.
OUTLINE, INLINE = 6.5, 2.6


def ink_hulls(per_pixel):
    """The oldest trick for an ink line: a slightly larger shell of every part, of which only the far side shows."""
    ink = flat(INK, "Outline", is_shell=True)
    for part in [part for part in parts if part["ink"] > 0]:
        hull = bpy.data.objects.new(part.name + " ink", part.data)
        bpy.data.collections["Ink"].objects.link(hull)
        hull.parent = part
        hull.visible_shadow = False
        # The same mesh, so that it follows whatever somebody does to the part.
        hull.material_slots[0].link = "OBJECT"
        hull.material_slots[0].material = ink
        hull.vertex_groups.new(name="Shell")
        shell = hull.modifiers.new("Ink", "SOLIDIFY")
        shell.thickness = OUTLINE * part["ink"] * per_pixel
        shell.offset = 1
        shell.use_flip_normals = True
        shell.use_rim = False
        shell.shell_vertex_group = "Shell"
        only = hull.modifiers.new("Only the shell", "MASK")
        only.vertex_group = "Shell"


def draw_lines(layer):
    """Freestyle: finer lines on the inside, pressed harder here than there."""
    settings = layer.freestyle_settings
    settings.crease_angle = math.radians(120)
    for old in list(settings.linesets):
        settings.linesets.remove(old)
    lines = settings.linesets.new("Ink")
    lines.select_silhouette = lines.select_contour = lines.select_border = lines.select_external_contour = True
    lines.select_crease = False
    style = lines.linestyle or bpy.data.linestyles.new("Ink")
    lines.linestyle = style
    style.color = rgb(INK)
    style.thickness = INLINE
    style.use_chaining = True
    pressed = style.thickness_modifiers.new("Pressed", "ALONG_STROKE")
    pressed.mapping = "CURVE"
    for at, value in ((0.0, 0.25), (0.35, 1.0), (0.7, 0.8), (1.0, 0.2)):
        pressed.curve.curves[0].points.new(at, value)
    pressed.curve.update()
    pressed.blend, pressed.influence, pressed.value_min, pressed.value_max = "MULTIPLY", 0.8, 0.3, 1.25
    shaky = style.thickness_modifiers.new("Shaky", "NOISE")
    shaky.amplitude, shaky.period, shaky.influence = 1.4, 24, 1


def stack(scene, paint_layer, line_layer):
    """The lines over the paint. The tree has moved between Blender 4 and 5."""
    if hasattr(scene, "compositing_node_group"):
        tree = scene.compositing_node_group = bpy.data.node_groups.new("Lines over paint", "CompositorNodeTree")
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        end = tree.nodes.new("NodeGroupOutput")
    else:
        scene.use_nodes = True
        tree = scene.node_tree
        tree.nodes.clear()
        end = tree.nodes.new("CompositorNodeComposite")
    over = tree.nodes.new("CompositorNodeAlphaOver")
    pictures = [socket for socket in over.inputs if socket.type == "RGBA"]
    for socket, layer in zip(pictures, (paint_layer, line_layer)):
        source = tree.nodes.new("CompositorNodeRLayers")
        source.layer = layer.name
        tree.links.new(source.outputs["Image"], socket)
    tree.links.new(over.outputs[0], end.inputs[0])


def light_and_camera(scene, azimuth, stands):
    a, e = math.radians(azimuth), math.radians(TILT)
    to_camera = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    right = Vector((math.cos(a), math.sin(a), 0))
    up = to_camera.cross(right)

    bpy.context.view_layer.update()
    points = np.array([part.matrix_world @ vertex.co for part in parts for vertex in part.data.vertices])
    across, above = points @ np.array(right), points @ np.array(up)
    width, height = np.ptp(across), np.ptp(above)
    scale = max(width, height) / (1 - 2 * MARGIN - 2 * OUTLINE / SIZE)
    edge = scale * (MARGIN + OUTLINE / SIZE)
    x = (across.max() + across.min()) / 2
    y = above.min() - edge + scale / 2 if stands else (above.max() + above.min()) / 2

    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = scale
    camera.matrix_world = Matrix.Translation(right * x + up * y + to_camera * 12) @ Matrix((right, up, to_camera)).transposed().to_4x4()
    scene.collection.objects.link(camera)
    scene.camera = camera

    def sun(name, direction, strength, color, casts_shadow):
        lamp = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
        lamp.data.energy, lamp.data.color, lamp.data.angle, lamp.data.use_shadow = strength, rgb(color), math.radians(4), casts_shadow
        lamp.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
        scene.collection.objects.link(lamp)

    sun("Morning sun", right * -0.6 + up * 0.7 + to_camera * 0.85, 2.9, "#fff0d8", True)
    sun("Fill", right * 0.8 + up * 0.1 + to_camera * 0.7, 0.5, "#ffd9b8", False)
    return scale / SIZE


def set_up():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    paints.clear()
    parts.clear()
    scene = bpy.context.scene
    render = scene.render
    engines = [engine.identifier for engine in render.bl_rna.properties["engine"].enum_items]
    # 4.2 to 4.5 call the present one NEXT. Before and after, it is just EEVEE, which may not be listed.
    render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    render.resolution_x = render.resolution_y = SIZE
    render.film_transparent = True
    scene.eevee.taa_render_samples = 64
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    render.image_settings.file_format = "WEBP"
    render.image_settings.color_mode = "RGBA"
    render.image_settings.quality = 90
    world = scene.world = bpy.data.worlds.new("Room")
    if not world.node_tree:
        world.use_nodes = True
    sky = next((node for node in world.node_tree.nodes if node.type == "BACKGROUND"), None) or world.node_tree.nodes.new("ShaderNodeBackground")
    if not sky.outputs[0].links:
        world.node_tree.links.new(sky.outputs[0], world.node_tree.nodes.new("ShaderNodeOutputWorld").inputs[0])
    sky.inputs[0].default_value = (*rgb("#ffe6cc"), 1)
    sky.inputs[1].default_value = 0.2
    for name in ("Figure", "Details", "Ink"):
        scene.collection.children.link(bpy.data.collections.new(name))
    return scene


def draw(name):
    build, folder, azimuth, stands = FIGURES[name]
    scene = set_up()
    build()
    per_pixel = light_and_camera(scene, azimuth, stands)
    ink_hulls(per_pixel)

    paint_layer = scene.view_layers[0]
    paint_layer.name = "Paint"
    line_layer = scene.view_layers.new("Lines")
    # Freestyle does not know what a shell is and would see nothing behind it. What is drawn on needs no lines of its own.
    for name_of_rest in ("Ink", "Details"):
        line_layer.layer_collection.children[name_of_rest].exclude = True
    line_layer.use_solid = line_layer.use_sky = False
    scene.render.use_freestyle = True
    paint_layer.use_freestyle = False
    draw_lines(line_layer)
    stack(scene, paint_layer, line_layer)

    target = ROOT / "public" / folder / f"{name}.webp"
    scene.render.filepath = str(target)
    (TMP / "blend").mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(TMP / "blend" / f"{name}.blend"), compress=True)
    bpy.ops.render.render(write_still=True)
    print(f"{target.relative_to(ROOT)}: {target.stat().st_size // 1024} KB")


def contact_sheet():
    """All of them side by side on dark red lacquer, where any leftover of a background would show."""
    names = [name for name in FIGURES if (ROOT / "public" / FIGURES[name][1] / f"{name}.webp").exists()]
    columns = 5
    rows = -(-len(names) // columns)
    sheet = np.ones((rows * SIZE, columns * SIZE, 4), dtype=np.float32)
    sheet[..., :3] = [int("#5a1f18"[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    for i, name in enumerate(names):
        picture = bpy.data.images.load(str(ROOT / "public" / FIGURES[name][1] / f"{name}.webp"))
        pixels = np.array(picture.pixels[:], dtype=np.float32).reshape(picture.size[1], picture.size[0], 4)
        # Blender counts rows from below.
        y, x = (rows - 1 - i // columns) * SIZE, i % columns * SIZE
        field, alpha = sheet[y : y + SIZE, x : x + SIZE, :3], pixels[..., 3:]
        field[:] = pixels[..., :3] * alpha + field * (1 - alpha)
    image = bpy.data.images.new("Sheet", columns * SIZE, rows * SIZE)
    image.pixels = sheet.ravel()
    image.file_format = "PNG"
    image.save(filepath=str(TMP / "preview_handdrawn_sheet.png"))


wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
unknown = [name for name in wanted if name not in FIGURES]
if unknown:
    sys.exit(f"No such picture: {', '.join(unknown)}. There are: {', '.join(FIGURES)}")
for wanted_name in wanted or FIGURES:
    draw(wanted_name)
contact_sheet()
