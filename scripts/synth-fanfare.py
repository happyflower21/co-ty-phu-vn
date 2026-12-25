"""Makes the two fanfares out of nothing but numbers: a village festival with a zither, a flute, clappers, drums, a gong.

    .venv-assets/Scripts/python -m pip install numpy                once
    .venv-assets/Scripts/python scripts/synth-fanfare.py            whichever is not in tmp_assets/raw_audio/ yet
    .venv-assets/Scripts/python scripts/synth-fanfare.py win        this one again, over an older win_raw.wav
    .venv-assets/Scripts/python scripts/trim-fanfare.py             then brings them into public/audio/

Both tunes were written for this game, on the five notes of its own music (src/audio/folkTunes.ts): C D E G A. Nothing
is left to chance: every run gives the same sound.
"""

import argparse
import sys
import wave
from pathlib import Path

try:
    import numpy as np
except ImportError:
    sys.exit("There is no numpy. Run this first:\n  .venv-assets/Scripts/python -m pip install numpy\nNothing has been changed.")

RAW = Path(__file__).resolve().parent.parent / "tmp_assets" / "raw_audio"
RATE = 44100
rng = np.random.default_rng(1945)


def pitch(sign):
    """As in folkTunes.ts, one octave up: 1 to 5 are C5 D5 E5 G5 A5, a comma is an octave lower, an apostrophe one higher."""
    octave = sign.count("'") - sign.count(",")
    return [523.25, 587.33, 659.26, 783.99, 880.0][int(sign[0]) - 1] * 2.0**octave


def seconds(length):
    return np.arange(int(length * RATE)) / RATE


def ramp(t, start, length):
    """From 0 to 1, without a corner."""
    return 0.5 - 0.5 * np.cos(np.pi * np.clip((t - start) / length, 0, 1))


def shaped(sound, gain_at):
    """The same sound with every frequency as loud as gain_at says."""
    size = len(sound) + RATE // 4
    freqs = np.fft.rfftfreq(size, 1 / RATE)
    return np.fft.irfft(np.fft.rfft(sound, size) * gain_at(freqs), size)[: len(sound)]


def noise(length, low, high):
    band = lambda f: 1 / np.sqrt((1 + (low / np.maximum(f, 1)) ** 4) * (1 + (f / high) ** 4))
    sound = shaped(rng.standard_normal(int(length * RATE)), band)
    return sound / np.sqrt(np.mean(sound**2))


def modes(length, table):
    """What rings when something is struck: (hertz, volume, seconds until it is 60 dB down, seconds until it is there)."""
    t = seconds(length)
    sound = np.zeros(len(t))
    for hertz, volume, fall, rise in table:
        sound += volume * np.sin(2 * np.pi * hertz * t + rng.uniform(0, 0.6)) * 10 ** (-3 * t / fall) * ramp(t, 0, rise)
    return sound


# ---------- Instruments: each gives one sound, with its peak near 1 ----------


def string(hertz, length, force=1.0, shake=0.0, bend=0.0):
    """Đàn tranh, after Karplus and Strong: one period of a plucked string goes round and round, a little duller each time.

    `shake` is the vibrato of the left hand (rung) in cents, `bend` how far below it is first plucked (nhấn).
    """
    t = seconds(length)
    size = max(64, int(4 * RATE / hertz))
    rounds = int(length * hertz * 1.03) + 2
    order = np.arange(1, size // 2)
    order = order[order * hertz < 15000]
    # A steel string, plucked near its end with a plectrum: the harder, the brighter.
    first = np.sin(np.pi * order * 0.13) / order * np.exp(-order * hertz / (4200 + 5000 * force))
    first = first * np.exp(1j * rng.normal(0, 0.35, len(order)))
    # What gets lost on each round is the filter in the loop. Its powers give all the rounds in one go.
    fall = 1 / np.clip(3.2 * (330 / hertz) ** 0.4, 1.3, 4.5) + 0.13 * (order * hertz / 1000) ** 1.8
    turns = np.zeros((rounds, size // 2 + 1), complex)
    turns[:, order] = first * 10 ** (-3 * np.arange(rounds)[:, None] / hertz * fall)
    wire = np.fft.irfft(turns, size, axis=1).ravel()
    cents = shake * np.sin(2 * np.pi * 5.6 * (t - 0.12)) * ramp(t, 0.12, 0.2) - bend * (1 - ramp(t, 0.04, 0.09))
    sound = np.zeros(len(t))
    # It swings in two directions that are not quite in tune, which is what makes it sing.
    for drift, share in ((-0.4, 0.72), (1.1, 0.28)):
        at = np.cumsum(hertz * 2 ** ((cents + drift) / 1200)) * size / RATE
        sound += share * np.interp(at, np.arange(len(wire)), wire)
    sound /= np.abs(sound).max()
    tick = noise(0.02, 1800, 6000) * np.exp(-np.arange(int(0.02 * RATE)) / (0.0022 * RATE))
    sound[: len(tick)] += 0.05 * force * tick
    return sound * ramp(t, 0, 0.0012) * (1 - ramp(t, length - 0.05, 0.05))


def flute(notes, length):
    """Sáo trúc: one breath over all the notes, given as (start, seconds, hertz, volume). It slides from one to the next."""
    t = seconds(length)
    base = notes[0][2]
    # The first note is reached from a little below.
    cents, volume = 35 * ramp(t, notes[0][0], 0.07) - 35, np.zeros(len(t))
    for i, (start, held, hertz, loud) in enumerate(notes):
        cents += 1200 * np.log2(hertz / notes[max(i - 1, 0)][2]) * ramp(t, start - 0.012, 0.035)
        shake = ramp(t, start + 0.16, 0.25) * (t < start + held)
        cents += 16 * shake * np.sin(2 * np.pi * 5.1 * (t - start))
        volume = np.maximum(volume, loud * ramp(t, start, 0.045) * (1 - ramp(t, start + held - 0.05, 0.08)) * (1 + 0.1 * shake * np.sin(2 * np.pi * 5.1 * (t - start) + 0.7)))
    hertz = base * 2 ** (cents / 1200)
    turn = 2 * np.pi * np.cumsum(hertz) / RATE
    tone = sum(share * volume**power * np.sin(order * turn) for order, share, power in ((1, 1, 1), (2, 0.24, 1.5), (3, 0.11, 1.8), (4, 0.03, 2), (5, 0.012, 2)))
    breath = noise(length, 900, 4200) * volume * (0.02 + 0.03 * np.exp(-((np.min([np.abs(t - n[0] - 0.03) for n in notes], axis=0) / 0.03) ** 2)))
    return tone + breath


def clapper(force=1.0, size=1.0):
    """Phách gỗ: two dry slats of wood."""
    table = [(1130, 1, 0.075, 0.0006), (1840, 0.6, 0.05, 0.0004), (2890, 0.28 * force, 0.03, 0.0003), (640, 0.4, 0.06, 0.0008)]
    sound = modes(0.16, [(hertz / size * rng.uniform(0.985, 1.015), *rest) for hertz, *rest in table])
    return sound / 1.6


def drum(length=1.5, force=1.0, size=1.0):
    """Trống hội: a buffalo skin as wide as a cart wheel. The higher modes are what a phone can play of it."""
    t = seconds(length)
    fall = 64 / size * (1 + 0.22 * np.exp(-t / 0.045))
    skin = 0.8 * np.sin(2 * np.pi * np.cumsum(fall) / RATE) * 10 ** (-3 * t / (0.95 * length))
    table = [(1.59, 0.7, 0.6), (2.14, 0.62, 0.48), (2.3, 0.5, 0.42), (2.92, 0.46 * force, 0.32), (3.6, 0.32 * force, 0.24), (4.6, 0.18 * force, 0.16)]
    skin += modes(length, [(64 / size * ratio, volume, fall_time, 0.002) for ratio, volume, fall_time in table])
    stick = noise(length, 90, 900) * np.exp(-t / 0.011) * 0.35 * force
    sound = np.tanh(1.1 * (skin * ramp(t, 0, 0.003) + stick))
    return sound / np.abs(sound).max() * (1 - ramp(t, length - 0.1, 0.1))


def rim(force=1.0):
    """"Cắc": the stick on the edge of the drum."""
    return modes(0.2, [(410, 0.7, 0.09, 0.001), (905, 0.6, 0.06, 0.0006), (1580, 0.35 * force, 0.04, 0.0005)]) / 1.4


def gong(length, hertz=130.81):
    """Chiêng đồng: it opens up after the stroke, and beats slowly while it rings away."""
    partials = [(1, 1, 8, 0.02), (1.006, 0.3, 7, 0.05), (1.5, 0.2, 4.5, 0.05), (2.0, 0.65, 6, 0.03), (2.009, 0.25, 5, 0.08), (2.76, 0.18, 3.4, 0.12),
                (3.01, 0.26, 4, 0.1), (4.07, 0.16, 2.8, 0.16), (5.21, 0.1, 2, 0.2), (6.6, 0.06, 1.5, 0.22), (0.5, 0.35, 4, 0.03)]
    sound = modes(length, [(hertz * ratio, volume, fall, rise) for ratio, volume, fall, rise in partials])
    felt = noise(0.12, 80, 700) * np.exp(-seconds(0.12) / 0.02)
    sound[: len(felt)] += 0.25 * felt
    return sound / np.abs(sound).max()


# ---------- The yard in front of the communal house ----------


class Yard:
    """Where everybody stands: `strings` and `others` are stereo, because only the zither has a body that rings along."""

    def __init__(self, length):
        self.length = length
        self.strings, self.others = (np.zeros((2, int(length * RATE))) for _ in range(2))

    def put(self, sound, at, volume, pan=0.0, group="others", is_loose=True):
        """`pan` goes from -1 to 1. Nobody plays like a clock: a few milliseconds, and never twice as loud."""
        if is_loose:
            at, volume = at + rng.normal(0, 0.004), volume * rng.uniform(0.9, 1.06)
        start = max(0, int(at * RATE))
        track = getattr(self, group)
        sound = sound[: track.shape[1] - start]
        angle = (pan + 1) * np.pi / 4
        track[:, start : start + len(sound)] += volume * np.outer((np.cos(angle), np.sin(angle)), sound)

    def pluck(self, sign, at, volume=0.5, length=1.6, pan=-0.12, **how):
        self.put(string(pitch(sign), min(length, self.length - at), force=min(1.0, volume * 1.6), **how), at, volume, pan, "strings")

    def octave(self, sign, at, volume=0.5, **how):
        """Song thanh: a string together with the one an octave below."""
        self.pluck(sign + ",", at - 0.008, volume * 0.62, **how)
        self.pluck(sign, at, volume, **how)

    def sweep(self, signs, at, length, volume=0.3):
        """Song á: over all the strings in one go, slow at first."""
        for i, sign in enumerate(signs):
            share = i / (len(signs) - 1)
            self.pluck(sign, at + length * share**0.8, volume * (0.55 + 0.45 * share), 1.2, pan=-0.4 + 0.5 * share)

    def tremolo(self, sign, at, length, volume=0.4):
        """Vê: the same string again and again, swelling."""
        for i in range(count := round(length * 11.5)):
            self.pluck(sign, at + length * i / count, volume * (0.5 + 0.5 * i / count), 0.7)

    def mix(self):
        """The body of the zither, the walls around the yard, and a soft edge on the loudest strokes."""
        size = 2 * RATE
        t = seconds(2)
        body = lambda f: 1 + sum(gain * np.exp(-((np.log2(np.maximum(f, 1) / hertz) / width) ** 2)) for hertz, gain, width in ((215, 0.5, 0.35), (430, 0.45, 0.3), (980, 0.25, 0.4)))
        # The other strings are tuned to the same five notes, and answer.
        answer = sum(np.sin(2 * np.pi * pitch(sign) * t) * np.exp(-t / 0.45) for sign in "1,, 4,, 5,, 1, 2, 3, 4, 5, 1 2 3 4 5 1'".split())
        far = np.stack([sum(noise(2, low, high) * 10 ** (-3 * t / fall) * share for low, high, fall, share in ((150, 1200, 1.15, 1), (1200, 5000, 0.7, 0.45))) for _ in "LR"])
        far *= ramp(t, 0.014, 0.02)
        for delay, volume in ((0.017, 6), (0.026, 5), (0.039, 4)):
            far[rng.integers(2), int(delay * RATE)] += volume
        both = []
        for side in range(2):
            wood = shaped(self.strings[side], body)
            dry = wood + 0.012 * echo(wood, answer) + self.others[side]
            both.append(dry + 0.15 * echo(dry, far[side]))
        # Warm: no rumble below the drum, and less and less from 5 kHz on.
        sound = np.stack([shaped(side, lambda f: (f / 38) ** 2 / (1 + (f / 38) ** 2) / np.sqrt(1 + (f / 7500) ** 2.4)) for side in both])
        sound /= np.abs(sound).max()
        return np.tanh(1.7 * sound) / np.tanh(1.7) * 0.8


def echo(sound, answer):
    """The sound as this answers it, about as loud as it was itself."""
    size = len(sound) + len(answer)
    return np.fft.irfft(np.fft.rfft(sound, size) * np.fft.rfft(answer / np.sqrt(np.sum(answer**2)), size), size)[: len(sound)]


# ---------- The two pieces ----------


def beat_drums(yard, start, eighth, bars):
    """"Tùng cắc, tùng cắc cắc tùng", with the clappers bustling in between."""
    for bar in range(bars):
        at = lambda i: start + (bar * 8 + i) * eighth
        for i, loud in ((0, 1), (3, 0.55), (4, 0.8)):
            yard.put(drum(0.9, loud), at(i), 0.62 * loud)
        for i, loud in ((2, 0.9), (5, 0.7), (6, 1)):
            yard.put(rim(loud), at(i), 0.34 * loud, 0.25)
        for i, loud in ((0, 1), (1.5, 0.55), (2, 0.8), (3, 0.6), (4, 1), (5.5, 0.55), (6, 0.8), (6.5, 0.5), (7, 0.7)):
            yard.put(clapper(loud, 1.0 if i % 2 else 1.12), at(i), 0.36 * loud, 0.5 if i % 2 else -0.5)


def read(line):
    """A line of eighths, where a dot lets the note before ring on: when each note starts, which one, and for how long."""
    signs = line.split()
    starts = [i for i, sign in enumerate(signs) if sign != "."]
    return [(i, signs[i], end - i) for i, end in zip(starts, [*starts[1:], len(signs)])]


def sing(yard, line, start, eighth, volume=0.5):
    """For the zither. What rings on is shaken by the left hand."""
    for i, sign, held in read(line):
        loud = volume * (1 if i % 4 == 0 else 0.86 if i % 2 == 0 else 0.74)
        yard.octave(sign, start + i * eighth, loud, length=0.5 + held * eighth * 1.6, shake=16 if held > 1 else 0, bend=60 if held > 1 and i % 8 == 4 else 0)


def blow(yard, line, start, eighth, volume=0.2):
    """For the flute, which plays all of it in one breath."""
    notes = [(0.05 + i * eighth, held * eighth * 0.97, pitch(sign), 1 if i % 4 == 0 else 0.86) for i, sign, held in read(line)]
    yard.put(flute(notes, 0.3 + len(line.split()) * eighth), start - 0.038, volume, 0.3)


def low(yard, line, start, eighth, volume=0.42):
    """The thumb, on the thick strings."""
    for i, sign, _ in read(line):
        yard.pluck(sign + ",,", start + i * eighth, volume, 1.5, pan=-0.3)


def finish(yard, at):
    """Everybody at once, and then only the bronze."""
    rest = yard.length - at
    yard.put(gong(rest), at, 1.0, 0.1, is_loose=False)
    yard.put(drum(2.0, 1.0, 1.08), at, 1.0, is_loose=False)
    yard.put(clapper(), at, 0.35, 0.4)
    for i, sign in enumerate(("1,,", "4,,", "1,", "4,", "1", "3", "1'")):
        yard.pluck(sign, at + 0.011 * i, 0.4, rest, shake=8)


def start_piece():
    """Seven seconds: the drum calls, the zither runs up, zither and flute take turns, one stroke."""
    yard = Yard(7.3)
    eighth = 60 / 132 / 2
    yard.put(gong(4.0), 0.02, 0.3, 0.1)
    # The drum calls everybody together: slow, faster, a roll.
    for i, loud in ((0, 1), (2, 0.8), (3, 0.62), (4, 0.95), (5, 0.6), (5.5, 0.6), (6, 0.7), (6.5, 0.75), (7, 0.85), (7.5, 0.95)):
        yard.put(drum(1.1 if i < 4 else 0.7, loud), 0.02 + i * eighth, 0.75 * loud)
    for i in (1, 1.5, 3.5, 4.5, 6.25, 6.75, 7.25, 7.75):
        yard.put(clapper(0.8), 0.02 + i * eighth, 0.3, 0.5 if i % 1 else -0.5)
    yard.sweep("1,, 2,, 3,, 4,, 5,, 1, 2, 3, 4, 5, 1 2 3 4 5".split(), 4.2 * eighth, 3.6 * eighth, 0.34)
    bar = 8 * eighth
    beat_drums(yard, bar, eighth, 2)
    sing(yard, "1' . 2' 1' 5 . 4 .   3 4 5 4 5 1' 2' 3'", bar, eighth, 0.56)
    blow(yard, "5 1' 2' .", bar + 4 * eighth, eighth, 0.2)
    blow(yard, "3' . 2' 1' 5 . 5 .", 2 * bar, eighth, 0.17)
    low(yard, "1 . . 4 5 . 4 .   1 . . 4 4 . 4 .", bar, eighth)
    finish(yard, 3 * bar)
    return yard.mix()


def win_piece():
    """Thirteen seconds: a roll, the tune twice as long and with the flute the second time, a run, one stroke that rings."""
    yard = Yard(13.8)
    eighth = 60 / 126 / 2
    for i in range(8):
        yard.put(drum(0.6, 0.45 + 0.07 * i), 0.02 + i * eighth / 2, 0.36 + 0.055 * i)
    yard.sweep("1,, 2,, 3,, 4,, 5,, 1, 2, 3, 4, 5, 1 2 3 4 5".split(), 0.05, 3.7 * eighth, 0.34)
    tune = 4 * eighth
    bar = 8 * eighth
    beat_drums(yard, tune, eighth, 4)
    sing(yard, "1' . 1' 5 1' . 2' .   3' . 2' 1' 5 . 4 .   4 . 5 1' 2' . 1' 5   4 3 4 5 1' . . .", tune, eighth, 0.56)
    low(yard, "1 . . 4 1 . 4 .   5 . . 3 4 . 4 .   4 . . 2 4 . 5 .   4 . 4 . 1 . 4 .", tune, eighth)
    blow(yard, "3' . . 2' 1' . 5 .", tune + bar, eighth, 0.13)
    blow(yard, "4 . 5 1' 2' . 1' 5   4 3 4 5 1' . . .", tune + 2 * bar, eighth, 0.2)
    yard.tremolo("1'", tune + 3 * bar + 5 * eighth, 2.6 * eighth, 0.26)
    # The last bar: two strokes, a breath, and up.
    last = tune + 4 * bar
    for i, sign in ((0, "5"), (2, "4")):
        yard.octave(sign, last + i * eighth, 0.6, shake=14)
        yard.pluck(("4" if i else "5") + ",,", last + i * eighth, 0.45)
        yard.put(drum(1.0, 1.0), last + i * eighth, 0.8)
        yard.put(clapper(), last + i * eighth, 0.4, -0.4)
        yard.put(rim(), last + (i + 1) * eighth, 0.34, 0.3)
    for i in range(8):
        at = last + (4 + i / 2) * eighth
        yard.octave("4, 5, 1 2 3 4 5 2'".split()[i], at, 0.36 + 0.03 * i, length=0.7)
        yard.put(drum(0.6, 0.5 + 0.06 * i), at, 0.3 + 0.055 * i)
        yard.put(clapper(0.7), at, 0.18 + 0.02 * i, 0.5 if i % 2 else -0.5)
    blow(yard, "4 5 1' 2'", last + 4 * eighth, eighth, 0.18)
    finish(yard, last + bar)
    return yard.mix()


PIECES = {"start": start_piece, "win": win_piece}


def save(sound, path):
    assert np.isfinite(sound).all() and np.abs(sound).max() < 1, "it would crackle"
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as file:
        file.setnchannels(2)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes((sound.T * 32767).round().astype("<i2").tobytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("names", nargs="*", metavar="start|win")
    names = parser.parse_args().names
    if unknown := set(names) - set(PIECES):
        parser.error(f"there is no {', '.join(sorted(unknown))}")
    seed = rng.bit_generator.state
    for name, piece in PIECES.items():
        # It may be the one from YuE 2.
        if not names and (there := sorted(RAW.glob(f"{name}_raw.*"))):
            print(f"{there[0].name} is there already, and stays. To make this one again: synth-fanfare.py {name}")
        elif not names or name in names:
            rng.bit_generator.state = seed
            sound = piece()
            save(sound, RAW / f"{name}_raw.wav")
            print(f"{name}_raw.wav: {sound.shape[1] / RATE:.1f} s")


if __name__ == "__main__":
    main()
