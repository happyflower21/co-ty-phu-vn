"""Makes the optional music, pictures, icons and 3D models of the game on free GPUs of Hugging Face Spaces.

    py -m venv .venv-assets
    .venv-assets/Scripts/python -m pip install gradio_client Pillow
    .venv-assets/Scripts/python scripts/generate-assets.py [music] [avatars] [icons] [models]

Whatever is there already is left alone, so a run that was cut short by the daily limit of the free GPUs goes on where
it stopped. A free token in the environment variable HF_TOKEN raises that limit; it is never printed or stored.
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from gradio_client import Client, handle_file
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PUBLIC, TMP = ROOT / "public", ROOT / "tmp_assets"

FIGURE_STYLE = (
    "handcrafted painted matte clay and carved wood tabletop board game miniature figurine, cute chunky chibi "
    "proportions, warm daytime studio lighting, clean soft colors, centered single object, slight 3/4 front view, full "
    "body visible, solid pure white background #FFFFFF, no floor shadow, no text, no watermark"
)
AVATARS = {
    "robot": "Cute retro copper miniature robot wearing a traditional Vietnamese woven straw conical hat (non la) and "
    "holding a tiny lantern, friendly warm eyes, round antique brass pedestal base, ",
    "cub": "Cute vintage Vietnamese red and cream Honda Super Cub motorbike with round headlight and brown leather seat, "
    "standing neatly on a round antique brass pedestal base, ",
    "pho": "Steaming Vietnamese Pho noodle soup in a traditional blue-and-white Bat Trang ceramic porcelain bowl with "
    "beef slices, green herbs, and a pair of wooden chopsticks resting on top, standing on a round antique brass "
    "pedestal base, ",
    "phin": "Traditional Vietnamese aluminum coffee drip filter (phin ca phe) perched on top of a small ribbed glass "
    "filled with layered brown iced coffee and white condensed milk, resting on a round antique brass pedestal base, ",
    "dragon": "Adorable little Vietnamese golden-bronze dragon statue inspired by Ly dynasty art with tiny emerald mane "
    "accents, curled playfully sitting upright on a round antique brass pedestal base, ",
    "cyclo": "Charming traditional Vietnamese wooden passenger cyclo rickshaw with a folded teal-green cloth canopy and "
    "warm red seat cushion, standing neatly on a round antique brass pedestal base, ",
}
ICON_STYLE = (
    "handcrafted painted clay tabletop board game icon, chunky simple shape readable at a very small size, warm daytime "
    "studio lighting, centered single object filling the frame, solid pure white background #FFFFFF, no floor shadow, "
    "no text, no watermark"
)
ICONS = {
    "sell-house": "Mini wooden house with a red tiled roof and a brass price tag hanging from it, ",
    "mortgage-seal": "Vintage red lacquer wax seal with a small brass key pressed into it, ",
    "gold-coin": "One thick embossed antique gold coin with a square hole in the middle, old Vietnamese coin style, ",
    "warning-pin": "Red wooden rubber stamp with a turned wooden handle and an exclamation mark, ",
}
HOLLOW = {"gold-coin"}
MODELS = {
    "go-gate": "Miniature traditional Vietnamese three-arched village gate with curved red tiled roofs, front view, ",
    "parking-pavilion": "Miniature open Vietnamese communal pavilion with a curved red tiled roof on wooden pillars, ",
    "landmark81": "Miniature slender modern skyscraper made of bundled square towers of different heights, ",
    "for-sale-sign": "Mini wooden signpost with one blank brass plate nailed to an oak board, ",
}
SONGS = {
    "bgm-lobby": (92, "Warm cozy Vietnamese lo-fi instrumental, gentle dan tranh plucked zither, soft nylon acoustic "
        "guitar, mellow woodblock percussion, sunny daytime cafe board game lobby vibe, relaxing, clean acoustic mix, "
        "seamless loop, 92 BPM, instrumental, no vocals"),
    "bgm-match": (116, "Playful upbeat tabletop board game background music, warm marimba, light wooden percussion, "
        "cheerful plucked strings, subtle Vietnamese bamboo flute accents, bright daytime adventure, catchy rhythm, "
        "clean studio mix, seamless loop, 116 BPM, instrumental, no vocals"),
}
SONG_SECONDS = 56

clients: dict[str, Client] = {}


def client(space: str) -> Client:
    if space not in clients:
        clients[space] = Client(space, token=os.environ.get("HF_TOKEN"), verbose=False, download_files=str(TMP / "download"))
    return clients[space]


# ---------- Spaces ----------
# What they take has been read from Client(space).view_api().


def qwen_21(prompt: str) -> str:
    """The answer to the first request is kept in the session, where the second one looks for it."""
    space = client("Qwen/Qwen-Image-2.1")
    choices = {"original_prompt": prompt, "enable_extend": False, "custom_size": True, "seed": 7}
    space.predict(**choices, input_images=[], quality="speed", randomize_seed=False, api_name="/prepare_request")
    return space.predict(**choices, width=1024, height=1024, api_name="/generate_request")


def qwen(prompt: str) -> str:
    options = {"aspect_ratio": "1:1", "num_inference_steps": 30, "prompt_enhance": False, "seed": 7, "randomize_seed": False}
    picture, _ = client("Qwen/Qwen-Image").predict(prompt=prompt, **options, api_name="/infer")
    return picture["path"] if isinstance(picture, dict) else picture


def ace_step(bpm: int, prompt: str) -> str:
    unused = dict.fromkeys(["simple_query_input", "param_18"], "") | dict.fromkeys(["param_14", "param_17", "param_47"])
    song = {"param_4": prompt, "param_5": "[Instrumental]", "param_6": bpm, "param_15": SONG_SECONDS, "param_16": 1}
    results = client("ACE-Music/Ace-Step-v1.5").predict(**unused, **song, param_30="mp3", api_name="/generation_wrapper")
    return next(path for path in results[8] if path.endswith(".mp3"))


def hunyuan(space: str):
    def run(picture: Path) -> str:
        # The second file is the one with paint on it.
        _, painted, *_ = client(space).predict(image=handle_file(str(picture)), octree_resolution=256, api_name="/generation_all")
        return painted["value"] if isinstance(painted, dict) else painted

    return run


PAINTERS = [qwen_21, qwen]
SCULPTORS = [hunyuan("tencent/Hunyuan3D-2.1"), hunyuan("tencent/Hunyuan3D-2")]


# ---------- Files ----------


def is_whole(file: Path) -> bool:
    """Whether there is a file that can be used, and not just the beginning of one."""
    if not file.is_file():
        return False
    if file.suffix == ".glb":
        head = file.read_bytes()[:12]
        return head[:4] == b"glTF" and int.from_bytes(head[8:12], "little") == file.stat().st_size
    if file.suffix == ".mp3":
        head = file.read_bytes()[:3]
        return file.stat().st_size > 200_000 and (head == b"ID3" or (head[0] == 0xFF and head[1] >= 0xE0))
    try:
        Image.open(file).load()
        return True
    except OSError:
        return False


def cut_out(source: Path) -> Image.Image:
    """Takes the white ground and the faint shadow on it away from around the thing, and all empty borders."""
    picture = Image.open(source).convert("RGB")
    width, height = picture.size
    red, green, blue = picture.split()
    lightest = ImageChops.lighter(ImageChops.lighter(red, green), blue)
    darkest = ImageChops.darker(ImageChops.darker(red, green), blue)
    # 255 for whatever is as light as paper and has as little color.
    bright = darkest.point(lambda level: 255 if level > 188 else 0)
    ground = ImageChops.darker(bright, ImageChops.subtract(lightest, darkest).point(lambda level: 255 if level < 16 else 0))
    # The same inside of the thing stays, except for the hole in the coin.
    starts = [(0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1)]
    for start in [*starts, (width // 2, height // 2)] if source.stem in HOLLOW else starts:
        if ground.getpixel(start) == 255:
            ImageDraw.floodfill(ground, start, 128)
    # Specks of the ground, and the outermost pixels of the thing, which still have some white in them.
    mask = ground.point(lambda level: 0 if level == 128 else 255).filter(ImageFilter.MedianFilter(7))
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    picture.putalpha(mask)
    return picture.crop(mask.getbbox())


def save_picture(source: Path, target: Path, stands: bool, size: int = 512) -> None:
    """Figures stand on the lower edge. Icons hover in the middle."""
    thing = cut_out(source)
    thing.thumbnail((size, size), Image.Resampling.LANCZOS)
    sheet = Image.new("RGBA", (size, size))
    sheet.paste(thing, ((size - thing.width) // 2, size - thing.height if stands else (size - thing.height) // 2))
    target.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(target, quality=88)


def make(target: Path, ways, *order) -> bool:
    """Asks one Space after the other. What is there already stays, and nothing is ever left half written."""
    if is_whole(target):
        return True
    for way in ways:
        try:
            made = way(*order)
            target.parent.mkdir(parents=True, exist_ok=True)
            part = target.with_name("part-" + target.name)
            if target.suffix == ".png":
                Image.open(made).save(part)
            else:
                shutil.copyfile(made, part)
            if is_whole(part):
                part.replace(target)
                print(f"  made {target.relative_to(ROOT).as_posix()}", flush=True)
                return True
            print(f"  {target.name}: what came back is not a whole file", flush=True)
        # Spaces fail in every way there is, and the next one may still work.
        except Exception as error:
            print(f"  {target.name}: {type(error).__name__}: {str(error)[:220]}", flush=True)
    return False


def paint(name: str, prompt: str) -> Path | None:
    original = TMP / "images" / f"{name}.png"
    return original if make(original, PAINTERS, prompt) else None


def make_pictures(folder: str, prompts: dict[str, str], style: str, stands: bool) -> list[Path]:
    targets = [PUBLIC / folder / f"{name}.webp" for name in prompts]
    for target, (name, prompt) in zip(targets, prompts.items()):
        if not is_whole(target) and (original := paint(name, prompt + style)):
            save_picture(original, target, stands)
    return targets


def make_models() -> list[Path]:
    prompts = {name: AVATARS[name] + FIGURE_STYLE for name in AVATARS} | {name: MODELS[name] + FIGURE_STYLE for name in MODELS}
    targets = [PUBLIC / "models" / f"{name}.glb" for name in prompts]
    for target, (name, prompt) in zip(targets, prompts.items()):
        if not is_whole(target) and (original := paint(name, prompt)):
            make(TMP / "raw_glb" / f"{name}.glb", SCULPTORS, original)
    subprocess.run([shutil.which("node") or "node", ROOT / "scripts" / "optimize-glb.mjs"], check=False)
    return targets


def make_music() -> list[Path]:
    targets = [PUBLIC / "audio" / f"{name}.mp3" for name in SONGS]
    for target, song in zip(targets, SONGS.values()):
        make(target, [ace_step], *song)
    return targets


KINDS = {
    "music": make_music,
    "avatars": lambda: make_pictures("avatars", AVATARS, FIGURE_STYLE, True),
    "icons": lambda: make_pictures("icons", ICONS, ICON_STYLE, False),
    "models": make_models,
}


def main() -> None:
    wanted = sys.argv[1:] or list(KINDS)
    if unknown := set(wanted) - set(KINDS):
        sys.exit(f"Unknown: {', '.join(unknown)}. There are: {', '.join(KINDS)}")
    report = {}
    for kind in wanted:
        print(kind, flush=True)
        report[kind] = {file.name: is_whole(file) for file in KINDS[kind]()}
    print(json.dumps({kind: {"done": [n for n, ok in files.items() if ok], "missing": [n for n, ok in files.items() if not ok]} for kind, files in report.items()}, indent=2))
    if any(not ok for files in report.values() for ok in files.values()):
        print(f"\nTo go on, tomorrow or with a token in HF_TOKEN:\n  .venv-assets/Scripts/python scripts/generate-assets.py {' '.join(wanted)}")
        sys.exit(1)


if __name__ == "__main__":
    main()
