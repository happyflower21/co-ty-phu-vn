"""Makes the optional music, pictures, icons and 3D models of the game on free GPUs of Hugging Face Spaces.

    py -m venv .venv-assets
    .venv-assets/Scripts/python -m pip install gradio_client Pillow
    .venv-assets/Scripts/python scripts/generate-assets.py [--only] [music] [avatars] [icons] [models] [cards]

The pictures for the event cards are extra: they are only made when they are asked for, by "--only cards". Whatever is there already is left alone, so a run that was cut short by the daily limit of the free GPUs goes on where
it stopped. A free token in the environment variable HF_TOKEN raises that limit; it is never printed or stored.
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from gradio_client import Client, handle_file
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC, TMP = ROOT / "public", ROOT / "tmp_assets"

# The same hand as in render-illustrated-assets.py, whose pictures these would stand next to.
GOUACHE = (
    "hand-painted Vietnamese tabletop board game gouache illustration, clean warm dark brown ink outlines, matte painterly "
    "shading, cute chunky stylized proportions, no pedestal, no base, NOT photorealistic, "
)
FIGURE_STYLE = GOUACHE + (
    "centered single object, slight 3/4 front view, full body visible, solid pure white background #FFFFFF, no floor "
    "shadow, no text, no watermark"
)
# Nothing below them: the game puts every figure on a base of its own, in the color of its player.
AVATARS = {
    "robot": "Cute retro copper miniature robot wearing a traditional Vietnamese woven straw conical hat (non la) and "
    "holding a tiny lantern, friendly warm eyes, both feet planted firmly and flat, directly on a plain white surface, no pedestal, no base, ",
    "cub": "Cute vintage Vietnamese red and cream Honda Super Cub motorbike with round headlight and brown leather seat, "
    "standing upright and steady with both wheels directly on a plain white surface, no pedestal, no base, ",
    "pho": "Steaming Vietnamese Pho noodle soup in a traditional blue-and-white Bat Trang ceramic porcelain bowl with "
    "beef slices, green herbs, and a pair of wooden chopsticks resting on top, the foot of the bowl sitting firmly and "
    "flat, directly on a plain white surface, no pedestal, no base, ",
    "phin": "Traditional Vietnamese aluminum coffee drip filter (phin ca phe) perched on top of a small ribbed glass "
    "filled with layered brown iced coffee and white condensed milk, the bottom of the glass standing firmly and flat, "
    "directly on a plain white surface, no pedestal, no base, ",
    "dragon": "Adorable little Vietnamese golden-bronze dragon statue inspired by Ly dynasty art with tiny emerald mane "
    "accents, curled playfully sitting upright, paws and belly resting firmly, directly on a plain white surface, no pedestal, no base, ",
    "cyclo": "Charming traditional Vietnamese wooden passenger cyclo rickshaw with a folded teal-green cloth canopy and "
    "warm red seat cushion, standing steady with all three wheels directly on a plain white surface, no pedestal, no base, ",
}
ICON_STYLE = GOUACHE + (
    "chunky simple shape readable at a very small size, centered single object filling the frame, solid pure white "
    "background #FFFFFF, no floor shadow, no text, no watermark"
)
ICONS = {
    "sell-house": "Mini wooden house with a red tiled roof and a brass price tag hanging from it, ",
    "mortgage-seal": "Vintage red lacquer wax seal with a small brass key pressed into it, ",
    "gold-coin": "One thick embossed antique gold coin with a square hole in the middle, old Vietnamese coin style, ",
    "warning-pin": "Red wooden rubber stamp with a turned wooden handle and an exclamation mark, ",
}
CARD_STYLE = GOUACHE + "square storybook scene painted up to all four edges, one clear subject, bright warm daylight, no text, no watermark"
# By what a card comes to, not one for each: several of them share a picture, as they share a drawing in the game.
CARDS = {
    "gain": "Red Vietnamese lucky money envelope bursting open with banknotes and old gold coins, ",
    "loss": "Worn leather wallet lying open and empty with the last gold coin rolling away, ",
    "jail": "Small old brick jail with a barred window and a big brass padlock, ",
    "free": "Rolled paper with a red wax seal lying on a brass key in front of an open jail door, ",
    "repair": "Little Vietnamese tube house under bamboo scaffolding with a hammer, a paint bucket and red roof tiles, ",
    "festival": "Hoi An street at a village feast with silk lanterns, a big red drum and paper flags, ",
    "blackout": "Vietnamese street at dusk with a tangled electricity pole, dark windows and one lit oil lamp, ",
}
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


def finish(script: str, *names: str) -> None:
    subprocess.run([shutil.which("node") or "node", ROOT / "scripts" / script, *names], check=False)


def make_pictures(folder: str, prompts: dict[str, str], style: str) -> list[Path]:
    targets = [PUBLIC / folder / f"{name}.webp" for name in prompts]
    missing = [target.stem for target in targets if not is_whole(target)]
    if painted := [name for name in missing if paint(name, prompts[name] + style)]:
        finish("cut-out.mjs", *painted)
    return targets


def make_cards() -> list[Path]:
    targets = [PUBLIC / "cards" / f"{name}.webp" for name in CARDS]
    for target, (name, prompt) in zip(targets, CARDS.items()):
        if not is_whole(target) and (original := paint(f"card-{name}", prompt + CARD_STYLE)):
            target.parent.mkdir(parents=True, exist_ok=True)
            part = target.with_name("part-" + target.name)
            Image.open(original).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS).save(part, quality=86)
            part.replace(target)
    return targets


def make_models() -> list[Path]:
    prompts = {name: AVATARS[name] + FIGURE_STYLE for name in AVATARS} | {name: MODELS[name] + FIGURE_STYLE for name in MODELS}
    targets = [PUBLIC / "models" / f"{name}.glb" for name in prompts]
    for target, (name, prompt) in zip(targets, prompts.items()):
        # Under a name of its own, which keeps cut-out.mjs from making a portrait of it.
        if not is_whole(target) and (original := paint(f"{name}-3d", prompt)):
            make(TMP / "raw_glb" / f"{name}.glb", SCULPTORS, original)
    if subprocess.run([sys.executable, ROOT / "scripts" / "stylize-glb-blender.py"], check=False).returncode:
        # Without Blender, they are at least made small enough.
        finish("optimize-glb.mjs")
    return targets


def make_music() -> list[Path]:
    targets = [PUBLIC / "audio" / f"{name}.mp3" for name in SONGS]
    for target, song in zip(targets, SONGS.values()):
        make(target, [ace_step], *song)
    return targets


KINDS = {
    "music": make_music,
    "avatars": lambda: make_pictures("avatars", AVATARS, FIGURE_STYLE),
    "icons": lambda: make_pictures("icons", ICONS, ICON_STYLE),
    "models": make_models,
    "cards": make_cards,
}


def main() -> None:
    wanted = [word for word in sys.argv[1:] if word != "--only"] or [kind for kind in KINDS if kind != "cards"]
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
