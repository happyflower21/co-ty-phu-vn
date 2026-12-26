// The two pieces that are played as long as nobody has put any music into public/audio/: made here note by note, on
// the five notes of a Vietnamese folk tune. A plucked string for the lobby, a marimba and a wooden bell for the match.

export type Music = 'lobby' | 'match'
type Voice = 'STRING' | 'MARIMBA' | 'BASS' | 'BLOCK'

export interface Note {
  /** In beats from the start of the bar. */
  at: number
  voice: Voice
  /** In hertz. */
  pitch: number
  volume: number
}

/** C D E G A, written as 1 to 5. */
const SCALE = [261.63, 293.66, 329.63, 392, 440]
const BEATS = 4

/** Eight halves of a beat per bar. A comma is an octave lower, an apostrophe one higher, and a dot lets it ring on. */
const TUNES: Record<Music, { bpm: number; melody: string[]; roots: string }> = {
  lobby: {
    bpm: 88,
    melody: [
      ...["3 . 4 . 5 . 4 3", "2 . . 3 1 . . .", "2 . 3 . 4 . 3 2", "1 . . 5, 1 . . ."],
      ...["3 . 4 . 5 . 1' .", "5 . 4 3 4 . . .", "3 . 2 . 1 . 2 3", "1 . . . . . . ."],
      ...["1' . . 5 4 . 5 .", "4 . 3 . 2 . . .", "3 . . 4 5 . 4 .", "3 . 2 . 3 . . ."],
      ...["5 . . 1' 2' . 1' .", "5 . 4 . 5 . . .", "4 . 3 . 2 . 1 5,", "1 . . . . . . ."],
    ],
    roots: '1415144115415541',
  },
  match: {
    bpm: 112,
    melody: [
      ...["1 3 4 . 5 4 3 .", "4 . 3 2 3 . . 2", "1 2 3 . 4 3 2 .", "1 . 5, . 1 . . ."],
      ...["3 4 5 . 1' 5 4 .", "5 . 4 3 4 . . 3", "2 3 4 . 3 2 1 5,", "1 . 1 . 1 . . ."],
      ...["5 . 5 4 5 . 1' .", "5 4 3 . 4 . . .", "3 . 3 2 3 . 4 .", "3 2 1 . 2 . . ."],
      ...["1' . 5 . 4 5 4 3", "2 . 3 . 4 . 5 .", "4 3 2 3 . 2 1 5,", "1 . . 4, 1 . . ."],
    ],
    roots: '1414545154154541',
  },
}
/** How much faster a match gets towards its end. */
const HURRY = 1.1

const pitchOf = (sign: string): number => SCALE[+sign[0] - 1] * (sign[1] === ',' ? 0.5 : sign[1] === "'" ? 2 : 1)

export const barSeconds = (music: Music, isTense: boolean): number =>
  (60 / TUNES[music].bpm / (music === 'match' && isTense ? HURRY : 1)) * BEATS

/** Everything to be heard in one bar. The piece starts anew after its last one, and is never played quite the same. */
export function notesOf(music: Music, bar: number, isTense: boolean, random: () => number): Note[] {
  const { melody, roots } = TUNES[music]
  const turn = bar % melody.length
  const root = pitchOf(roots[turn]) / 2
  const isMatch = music === 'match'
  const notes: Note[] = []
  for (const [i, sign] of melody[turn].split(' ').entries()) {
    // Now and then a note between two beats is left out.
    if (sign === '.' || (i % 2 === 1 && random() < 0.15)) continue
    const volume = (i % 4 === 0 ? 1 : 0.78) * (0.85 + random() * 0.15)
    notes.push({ at: i / 2, voice: isMatch ? 'MARIMBA' : 'STRING', pitch: pitchOf(sign), volume })
  }
  if (isMatch) {
    for (const [at, share] of [[0, 1], [1.5, 1.5], [2, 1], [3, 1.5]]) notes.push({ at, voice: 'BASS', pitch: root * share, volume: 0.8 })
    // "Cốc", on the second and the fourth beat. Towards the end, it does not rest any more.
    for (const at of isTense ? [0.5, 1, 1.5, 2.5, 3, 3.5] : [1, 3, 3.5]) {
      notes.push({ at, voice: 'BLOCK', pitch: at % 1 ? 700 : 880, volume: at % 1 ? 0.55 : 1 })
    }
  } else {
    // The other hand: a low string, and the two above it in between.
    for (const [at, share, volume] of [[0, 1, 1], [1.5, 1.5, 0.5], [2.5, 2, 0.45]]) notes.push({ at, voice: 'BASS', pitch: root * share, volume })
  }
  return notes
}

/** Every voice: how loud it is, for how long it rings, how much of its brightness is let through, and what it is made of. */
const VOICES: Record<Voice, { volume: number; seconds: number; cutoff: number; parts: [type: OscillatorType, partial: number, share: number, ring: number][] }> = {
  /** Đàn tranh: a steel string on a hollow body, heard from the next room. */
  STRING: { volume: 0.2, seconds: 1.9, cutoff: 2100, parts: [['triangle', 1, 1, 1], ['sine', 2, 0.32, 0.55], ['sine', 3.01, 0.1, 0.25]] },
  /** A bar of rosewood is tuned to have its next tone two octaves higher. */
  MARIMBA: { volume: 0.2, seconds: 0.55, cutoff: 2600, parts: [['sine', 1, 1, 1], ['sine', 4, 0.22, 0.22], ['triangle', 1, 0.16, 0.4]] },
  BASS: { volume: 0.15, seconds: 1.3, cutoff: 620, parts: [['triangle', 1, 1, 1], ['sine', 2, 0.2, 0.5]] },
  /** Mõ. */
  BLOCK: { volume: 0.035, seconds: 0.07, cutoff: 1800, parts: [['triangle', 1, 1, 1]] },
}

/** Takes apart what a sound was made with once it is over: until its next clean-up, the page would go on working on it. */
export function tidyUp(source: AudioScheduledSourceNode, ...others: AudioNode[]): void {
  source.onended = () => [source, ...others].forEach((node) => node.disconnect())
}

/** Strikes one note, `at` seconds on the clock of `context`. */
export function strike(context: AudioContext, output: AudioNode, { voice, pitch, volume }: Note, at: number): void {
  const { volume: full, seconds, cutoff, parts } = VOICES[voice]
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  // What is bright about a string is gone long before the rest.
  filter.frequency.setValueAtTime(cutoff, at)
  filter.frequency.exponentialRampToValueAtTime(cutoff * 0.45, at + seconds * 0.6)
  filter.connect(output)
  for (const [type, partial, share, ring] of parts) {
    const [body, gain] = [context.createOscillator(), context.createGain()]
    body.type = type
    // The finger pulls the string up to its tone.
    body.frequency.setValueAtTime(pitch * partial * (voice === 'STRING' ? 0.988 : 1), at)
    body.frequency.exponentialRampToValueAtTime(pitch * partial, at + 0.05)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(full * volume * share, at + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds * ring)
    body.connect(gain).connect(filter)
    // The first part always rings the longest.
    if (ring === 1) tidyUp(body, gain, filter)
    else tidyUp(body, gain)
    body.start(at)
    body.stop(at + seconds * ring)
  }
}
