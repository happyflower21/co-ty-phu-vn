"""Cuts the two fanfares out of what YuE 2 has made, evens out their loudness and puts them into public/audio/.

    .venv-assets/Scripts/python -m pip install imageio-ffmpeg       once, unless there is an ffmpeg on this computer
    .venv-assets/Scripts/python scripts/trim-fanfare.py             both, as far as they are there
    .venv-assets/Scripts/python scripts/trim-fanfare.py win --from 41.5   from this second on, chosen by ear

Takes tmp_assets/raw_audio/win_raw.* and start_raw.*, in any format. By itself it looks for the loudest stretch that
begins with a beat and ends where the music draws breath. It cannot tell what is sung there: so listen to it.
"""

import argparse
import json
import math
import shutil
import subprocess
import sys
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW, AUDIO = ROOT / "tmp_assets" / "raw_audio", ROOT / "public" / "audio"

#: Seconds: the shortest and the longest that it may be, and how long it takes to come and to go.
SHAPES = {"win": (12, 15, 0.08, 1.5), "start": (6, 8, 0.05, 0.8)}
#: EBU R128. Peaks stay a little below the top, because MP3 adds something to them.
LOUDNESS = "loudnorm=I=-14:TP=-1.5:LRA=20"

RATE, FRAME = 8000, 0.05
#: This much below the loudest moment counts as silence.
SILENCE_DB = 40


def find_ffmpeg():
    if found := shutil.which("ffmpeg"):
        return found
    try:
        import imageio_ffmpeg
    except ImportError:
        sys.exit("There is no ffmpeg. Run this first:\n  .venv-assets/Scripts/python -m pip install imageio-ffmpeg\nNothing has been changed.")
    return imageio_ffmpeg.get_ffmpeg_exe()


def ffmpeg(*options):
    done = subprocess.run([find_ffmpeg(), "-hide_banner", "-nostdin", "-y", *map(str, options)], capture_output=True)
    if done.returncode:
        raise ValueError(done.stderr.decode(errors="replace").strip().splitlines()[-1])
    return done


def powers_of(file):
    """How strong the sound is, frame by frame."""
    samples = array("h", ffmpeg("-i", file, "-map", "0:a:0", "-ac", 1, "-ar", RATE, "-f", "s16le", "-").stdout)
    size = int(RATE * FRAME)
    return [sum(s * s for s in samples[i : i + size]) / size for i in range(0, len(samples) - size + 1, size)]


def choose(powers, shortest, longest):
    """The first and the last second of the best stretch."""
    db = lambda power: 10 * math.log10(max(power, 1))
    loud = [i for i, power in enumerate(powers) if db(power) > db(max(powers)) - SILENCE_DB]
    first, last = loud[0], loud[-1] + 1
    low, high = round(shortest / FRAME), round(longest / FRAME)
    if last - first <= high:
        return first * FRAME, last * FRAME

    sums = [0]
    for power in powers:
        sums.append(sums[-1] + power)
    level = lambda a, b: db((sums[b] - sums[a]) / (b - a))
    # What counts as a clear beginning or end is a jump of up to 12 dB within a third of a second.
    near = round(0.3 / FRAME)
    jump = lambda quiet, loud: min(max(loud - quiet, 0), 12)
    # Those of the piece itself are as clear as can be.
    enters = {a: 12 if a - near < first else jump(level(a - near, a), level(a, a + near)) for a in range(first, last - low + 1)}
    leaves = {b: 12 if b + near > last else jump(level(b, b + near), level(b - near, b)) for b in range(first + low, last + 1)}
    cuts = ((a, b) for a in enters for b in range(a + low, min(a + high, last) + 1))
    a, b = max(cuts, key=lambda cut: level(*cut) + (enters[cut[0]] + leaves[cut[1]]) / 4)
    return a * FRAME, b * FRAME


def master(name, start=None):
    raw = next(iter(sorted(RAW.glob(f"{name}_raw.*"))), None)
    if not raw:
        print(f"{name}: there is no {RAW.relative_to(ROOT).as_posix()}/{name}_raw.*")
        return False
    shortest, longest, fade_in, fade_out = SHAPES[name]
    powers = powers_of(raw)
    if not powers or max(powers) < 1:
        raise ValueError("there is nothing to be heard in it")
    if start is None:
        start, end = choose(powers, shortest, longest)
    else:
        end = min(start + longest, len(powers) * FRAME)
    length = end - start
    if length < fade_in + fade_out:
        raise ValueError(f"only {max(length, 0):.1f} s are left of it")

    cut = f"atrim={start:.3f}:{end:.3f},asetpts=PTS-STARTPTS,aformat=channel_layouts=stereo"
    fades = f"afade=t=in:d={fade_in},afade=t=out:st={length - fade_out:.3f}:d={fade_out}"
    report = ffmpeg("-i", raw, "-map", "0:a:0", "-af", f"{cut},{fades},{LOUDNESS}:print_format=json", "-f", "null", "-").stderr.decode(errors="replace")
    found = json.loads(report[report.rindex("{") : report.rindex("}") + 1])
    # Known beforehand, the loudness can be corrected by turning one knob, which leaves the music as lively as it was.
    known = ":".join(f"measured_{key}={found[f'input_{key.lower()}']}" for key in ("I", "TP", "LRA", "thresh"))
    sound = f"{cut},{LOUDNESS}:{known}:offset={found['target_offset']},aresample=44100,{fades}"

    # Never half a file where the game would find it.
    target = AUDIO / f"fanfare-{name}.mp3"
    part = target.with_suffix(".part")
    AUDIO.mkdir(parents=True, exist_ok=True)
    # Without the cover and the names that came with it.
    ffmpeg("-i", raw, "-map", "0:a:0", "-map_metadata", -1, "-af", sound, "-c:a", "libmp3lame", "-b:a", "128k", "-f", "mp3", part)
    part.replace(target)
    print(f"{target.relative_to(ROOT).as_posix()}: {length:.1f} s, from {start:.1f} to {end:.1f} of {raw.name}, {target.stat().st_size // 1024} KB")
    if length < shortest:
        print(f"  That is less than {shortest} s, because there is no more of it.")
    return True


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument("names", nargs="*", metavar="win|start")
    options.add_argument("--from", dest="start", type=float, metavar="SECOND", help="where to begin, for one of them")
    asked = options.parse_args()
    if unknown := set(asked.names) - set(SHAPES):
        options.error(f"unknown: {', '.join(unknown)}. There are: {', '.join(SHAPES)}")
    if asked.start is not None and (len(asked.names) != 1 or asked.start < 0):
        options.error("--from needs the name of one fanfare, and a second that is not below zero")
    is_done = True
    for name in asked.names or SHAPES:
        try:
            is_done &= master(name, asked.start)
        except ValueError as error:
            print(f"{name}: {error}")
            is_done = False
    sys.exit(not is_done)


if __name__ == "__main__":
    main()
