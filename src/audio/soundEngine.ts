import { dropIn, type EFFECT_NAMES, type JINGLE_NAMES } from '../assets/dropIns'
import type { DiceSet } from '../engine/types'
import { DICE_BOUNCES, DICE_MS } from '../network/pace'
import { barSeconds, notesOf, strike, tidyUp, type Music } from './folkTunes'

// Every sound is made on the spot, the way it would be at a real table: by knocking on wood, tapping
// brass and blowing a whistle. A browser that cannot do that stays silent, and nothing else changes.
// So is the music. Files in public/audio/ take the place of the music and of some of the sounds.

export type Sound =
  | `DICE_${DiceSet}`
  | ('BELL' | 'DRUM' | 'COIN' | 'PAY' | 'PAPER' | 'BUILD' | 'WHISTLE' | 'CHIME' | 'OPENING' | 'FANFARE' | 'RUIN')

type SoundFile = (typeof JINGLE_NAMES | typeof EFFECT_NAMES)[number]
/** The dice of porcelain and of bronze keep the voice that is made here: the recording is of wood. */
const RECORDINGS: Partial<Record<Sound, SoundFile>> = {
  OPENING: 'fanfare-start',
  FANFARE: 'fanfare-win',
  DICE_CREAM: 'sfx-dice',
  DICE_WOOD: 'sfx-dice',
  COIN: 'sfx-coins',
  PAY: 'sfx-coins',
  BELL: 'sfx-drum',
  DRUM: 'sfx-drum',
  CHIME: 'sfx-drum',
  PAPER: 'sfx-card',
  WHISTLE: 'sfx-jail',
}
/** How much of the music is left while one of these is played from its file. */
const HUSHED: Partial<Record<Sound, number>> = { OPENING: 0.3, FANFARE: 0 }

let context: AudioContext | null = null
let output: GainNode
let noise: AudioBuffer
/** From 0 to 1. */
let loudness = { music: 0.5, effects: 1 }
const gainOf = (effects: number) => 0.55 * effects

function open(): void {
  context = new AudioContext()
  output = context.createGain()
  output.gain.value = gainOf(loudness.effects)
  output.connect(context.destination)
  noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
  noise.getChannelData(0).forEach((_, i, samples) => (samples[i] = Math.random() * 2 - 1))
  for (const name of new Set(Object.values(RECORDINGS))) load(name)
}

const recordings = new Map<SoundFile, AudioBuffer>()

/** Ahead of time, so that it can be heard at once. Until then, and without a file, the sound is made here. */
async function load(name: SoundFile): Promise<void> {
  const url = dropIn(`audio/${name}.mp3`)
  if (!url) return
  try {
    const file = await fetch(url)
    recordings.set(name, await context!.decodeAudioData(await file.arrayBuffer()))
  } catch (error) {
    console.warn(`public/audio/${name}.mp3 cannot be played, so the built-in sound stays.`, error)
  }
}

/** To be called once: browsers keep a page quiet until somebody has touched it. */
export function prepareSound(): void {
  const wake = () => {
    try {
      if (!context) {
        open()
        // Some browsers have it running from the start.
        followMusic()
      }
      if (context!.state !== 'running') context!.resume().then(followMusic).catch(() => {})
      // The list of voices is only put together once somebody has asked for it.
      speechSynthesis.getVoices()
    } catch {
      // No sound, then.
    }
  }
  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, wake, { passive: true })
  // Nobody wants to hear a page that they have put away, and it should not cost them any power either.
  addEventListener('visibilitychange', () => {
    followMusic()
    if (isHidden()) globalThis.speechSynthesis?.cancel()
    if (!context) return
    if (isHidden()) context.suspend().catch(() => {})
    else context.resume().then(followMusic).catch(() => {})
  })
}

const isHidden = (): boolean => globalThis.document?.visibilityState === 'hidden'

export function setLoudness(wanted: typeof loudness): void {
  loudness = wanted
  if (context) output.gain.value = gainOf(loudness.effects)
  if (!loudness.effects && 'speechSynthesis' in globalThis) speechSynthesis.cancel()
  followMusic()
}

// ---------- Music ----------

export type { Music }
const FADE_MS = 500
/** Somebody has left: a fanfare has to make way sooner than that. */
const CUT_MS = 250
/** Bars are written down this long before they are heard, which a busy page needs. */
const AHEAD_SEC = 0.6

interface Player {
  gain: GainNode
  isPlaying: boolean
  /** Goes on where it is, if it has not stopped yet. */
  start(): void
  stop(): void
}
const players = new Map<Music, Player>()
let track: Music | null = null
let isTense = false
/** What a fanfare leaves of the music, from 0 to 1. */
let share = 1
let hushTimers: ReturnType<typeof setTimeout>[] = []
/** The last one that was played from its file. */
let fanfare: { source: AudioBufferSourceNode; gain: GainNode } | null = null

/** Goes over to another piece, or to none, or starts as soon as the page has been touched. */
export function playMusic(wanted: Music | null): void {
  track = wanted
  // It belongs to the screen that has just been left. The end of a match asks for no music, and must not lose its own.
  if (wanted) cutFanfare()
  followMusic()
}

function cutFanfare(): void {
  hushTimers.forEach(clearTimeout)
  share = 1
  if (!fanfare) return
  fade(fanfare.gain, 0, 0, CUT_MS)
  fanfare.source.stop(context!.currentTime + CUT_MS / 1000)
  fanfare = null
}

/** Has the piece that is made here hurry a little, from its next bar on. */
export function setTension(isHigh: boolean): void {
  isTense = isHigh
}

/** Turns the music down for a while. All times in seconds. */
function hush(left: number, delay: number, seconds: number): void {
  const turn = (to: number, after: number) =>
    setTimeout(() => {
      share = to
      followMusic()
    }, after * 1000)
  hushTimers = [turn(left, delay), turn(1, delay + seconds)]
}

function openPlayer(name: Music): Player {
  const gain = context!.createGain()
  gain.gain.value = 0
  gain.connect(context!.destination)
  const url = dropIn(`audio/bgm-${name}.mp3`)
  return { gain, isPlaying: false, ...(url ? recording(url, gain) : band(name, gain)) }
}

function recording(url: string, output: GainNode): Pick<Player, 'start' | 'stop'> {
  const audio = new Audio(url)
  audio.loop = true
  // Volume goes through the context, because phones ignore that of the element.
  context!.createMediaElementSource(audio).connect(output)
  return { start: () => void audio.play().catch(() => {}), stop: () => audio.pause() }
}

/** Plays it live, bar by bar. */
function band(name: Music, output: GainNode): Pick<Player, 'start' | 'stop'> {
  let timer: ReturnType<typeof setInterval> | undefined
  let bar = 0
  let barAt = 0
  const goOn = () => {
    const now = context!.currentTime
    if (barAt > now + AHEAD_SEC) return
    // After a break, or when the page was too busy: later, but in time.
    barAt = Math.max(barAt, now + 0.06)
    const seconds = barSeconds(name, isTense)
    for (const note of notesOf(name, bar, isTense, Math.random)) strike(context!, output, note, barAt + (note.at / 4) * seconds)
    bar++
    barAt += seconds
  }
  return {
    start: () => {
      if (timer !== undefined) return
      goOn()
      timer = setInterval(goOn, 200)
    },
    stop: () => {
      clearInterval(timer)
      timer = undefined
    },
  }
}

/** Brings the music to what is wanted right now: which piece, how loud, or none at all. */
function followMusic(): void {
  if (context?.state !== 'running') return
  const wanted = loudness.music > 0 && !isHidden() ? track : null
  let delay = 0
  for (const [name, player] of players) {
    if (name === wanted || !player.isPlaying) continue
    player.isPlaying = false
    fade(player.gain, 0, 0)
    setTimeout(() => player.isPlaying || player.stop(), FADE_MS)
    // One after the other: two pieces at once would only be noise.
    delay = FADE_MS / 1000
  }
  if (!wanted) return
  const player = players.get(wanted) ?? openPlayer(wanted)
  players.set(wanted, player)
  if (!player.isPlaying) player.start()
  player.isPlaying = true
  fade(player.gain, 0.6 * loudness.music * share, delay)
}

function fade({ gain }: GainNode, to: number, delay: number, ms = FADE_MS): void {
  const now = context!.currentTime
  gain.cancelScheduledValues(now)
  gain.setValueAtTime(gain.value, now + delay)
  gain.linearRampToValueAtTime(to, now + delay + ms / 1000)
}

// ---------- Instruments ----------

/** Times in seconds, on the context's own clock. */
function envelope(at: number, seconds: number, volume: number): GainNode {
  const gain = context!.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  gain.connect(output)
  return gain
}

/** A body that has been struck: its tone sinks from one pitch to another while it dies away. */
function tone(at: number, [from, to]: readonly [number, number], seconds: number, volume: number, type: OscillatorType = 'sine'): void {
  const body = context!.createOscillator()
  body.type = type
  body.frequency.setValueAtTime(from, at)
  body.frequency.exponentialRampToValueAtTime(to, at + seconds)
  const gain = envelope(at, seconds, volume)
  body.connect(gain)
  tidyUp(body, gain)
  body.start(at)
  body.stop(at + seconds)
}

/** A touch, a swish, a breath: noise around one pitch. */
function hiss(at: number, [from, to]: readonly [number, number], seconds: number, volume: number, focus = 1.5): void {
  const air = context!.createBufferSource()
  const filter = context!.createBiquadFilter()
  air.buffer = noise
  filter.type = 'bandpass'
  filter.Q.value = focus
  filter.frequency.setValueAtTime(from, at)
  filter.frequency.exponentialRampToValueAtTime(to, at + seconds)
  const gain = envelope(at, seconds, volume)
  air.connect(filter).connect(gain)
  tidyUp(air, filter, gain)
  air.start(at, Math.random() * 0.5)
  air.stop(at + seconds)
}

function pluck(at: number, pitch: number, volume = 0.26): void {
  tone(at, [pitch * 1.006, pitch], 0.7, volume, 'triangle')
  tone(at, [pitch * 2.01, pitch * 2], 0.32, volume * 0.35)
  hiss(at, [pitch * 3, pitch * 3], 0.02, volume * 0.5)
}

/** The scale of the đàn tranh. */
const STRINGS = [587, 659, 784, 880, 988, 1175, 1319, 1568]

/** Two dice bounce until they lie still. The one that comes down first is a little lower in pitch. */
const rolling =
  (knock: (at: number, volume: number, pitch: number, isFirst: boolean) => void) =>
  (at: number, rate = 1): void => {
    for (const [i, share] of DICE_BOUNCES.entries()) {
      for (const lead of [0.09, 0]) knock(at + ((share * DICE_MS) / 1000 - lead) / rate, 0.7 / 1.9 ** i, lead ? 0.86 : 1, i === 0 && lead > 0)
    }
  }

const RECIPES: Record<Sound, (at: number, rate?: number) => void> = {
  DICE_CREAM: rolling((at, volume, pitch) => {
    hiss(at, [2700 * pitch, 1900], 0.045, volume, 2.5)
    tone(at, [520 * pitch, 310], 0.06, volume * 0.6, 'triangle')
  }),
  /** The clear ring of thin porcelain. */
  DICE_CERAMIC: rolling((at, volume, pitch) => {
    for (const [partial, share] of [[1, 0.4], [1.83, 0.22], [2.76, 0.12]]) {
      tone(at, [2620 * pitch * partial * 1.01, 2620 * pitch * partial], 0.17, volume * share)
    }
    hiss(at, [6200, 4800], 0.02, volume * 0.5, 2)
  }),
  /** Heavy rosewood on a thick board. */
  DICE_WOOD: rolling((at, volume, pitch) => {
    tone(at, [262 * pitch, 128], 0.12, volume * 1.1, 'triangle')
    tone(at, [610 * pitch, 380], 0.045, volume * 0.4, 'triangle')
    hiss(at, [900, 520], 0.05, volume * 0.6, 1.2)
  }),
  /** Solid metal, and under its first blow the deep voice of a bronze drum. */
  DICE_DRAGON: rolling((at, volume, pitch, isFirst) => {
    for (const [partial, share] of [[1, 0.34], [2.32, 0.18], [4.25, 0.08]]) {
      tone(at, [930 * pitch * partial * 1.02, 930 * pitch * partial], 0.15, volume * share)
    }
    hiss(at, [3400, 2100], 0.03, volume * 0.5, 2)
    if (!isFirst) return
    for (const [drum, share, seconds] of [[98, 0.5, 1.3], [147, 0.34, 1], [235, 0.22, 0.7], [312, 0.12, 0.5]]) tone(at, [drum * 1.05, drum], seconds, share)
  }),
  /** For a double. */
  BELL(at) {
    for (const [i, pitch] of [1047, 1319, 1568].entries()) {
      for (const [partial, volume, seconds] of [[1, 0.2, 0.9], [2, 0.1, 0.6], [3.01, 0.06, 0.4], [4.2, 0.03, 0.25]]) {
        tone(at + i * 0.11, [pitch * partial, pitch * partial], seconds, volume)
      }
    }
  },
  /** The big drum of a village feast: "tùng, cắc cắc, tùng". */
  DRUM(at) {
    for (const [start, volume] of [[0, 0.65], [0.46, 0.85]]) {
      tone(at + start, [158, 66], 0.62, volume * 0.85)
      tone(at + start, [236, 118], 0.24, volume * 0.35)
      hiss(at + start, [420, 180], 0.07, volume * 0.6, 0.8)
    }
    for (const start of [0.2, 0.32]) {
      tone(at + start, [1150, 820], 0.05, 0.3, 'triangle')
      hiss(at + start, [2300, 1700], 0.03, 0.35, 2)
    }
  },
  COIN(at) {
    for (const [i, pitch] of [2093, 2637, 2349].entries()) {
      for (const [partial, volume] of [[1, 0.16], [1.52, 0.08], [2.41, 0.05]]) {
        tone(at + i * 0.075, [pitch * partial, pitch * partial], 0.3, volume)
      }
    }
  },
  PAY(at) {
    hiss(at, [3600, 1300], 0.17, 0.3, 0.8)
    tone(at + 0.09, [1568, 1540], 0.16, 0.12)
    tone(at + 0.17, [1245, 1220], 0.2, 0.12)
  },
  PAPER(at) {
    hiss(at, [1100, 4300], 0.13, 0.35, 1)
    hiss(at + 0.16, [2400, 900], 0.07, 0.3, 1)
  },
  /** "Cộp": the house has come down on the card. */
  BUILD(at) {
    tone(at, [200, 84], 0.15, 0.9)
    tone(at, [780, 430], 0.05, 0.4, 'triangle')
    hiss(at, [950, 600], 0.05, 0.5)
  },
  /** Two blows of a policeman's whistle, with the pea rattling in it. */
  WHISTLE(at) {
    for (const [start, seconds] of [[0, 0.17], [0.25, 0.5]]) {
      for (let t = 0; t < seconds; t += 0.028) {
        tone(at + start + t, [2380, 2260], 0.034, 0.16)
        tone(at + start + t, [2510, 2400], 0.034, 0.1)
      }
      hiss(at + start, [2400, 2300], seconds, 0.12, 4)
    }
  },
  CHIME(at) {
    for (const [i, pitch] of STRINGS.slice(0, 6).entries()) pluck(at + i * 0.07, pitch)
  },
  OPENING: (at) => RECIPES.CHIME(at),
  FANFARE(at) {
    for (const [i, pitch] of [...STRINGS, 1319, 1568].entries()) pluck(at + i * 0.09, pitch)
    // The gong at the end of the feast.
    for (const [pitch, volume] of [[98, 0.5], [147, 0.3], [235, 0.2], [312, 0.12]]) tone(at + 0.95, [pitch * 1.01, pitch], 2.4, volume)
  },
  /** The last coins roll away, each lower than the one before, and the lid of the box falls shut. */
  RUIN(at) {
    for (const [i, pitch] of [1319, 1047, 880, 659].entries()) tone(at + i * 0.14, [pitch, pitch * 0.93], 0.32, 0.2, 'triangle')
    tone(at + 0.62, [150, 58], 0.9, 0.8)
    hiss(at + 0.62, [700, 260], 0.12, 0.45, 0.9)
  },
}

function schedule(delayMs: number, work: (at: number) => void): void {
  // What cannot be heard now would otherwise all come at once as soon as the page is touched.
  if (!loudness.effects || context?.state !== 'running') return
  try {
    work(context.currentTime + Math.max(delayMs, 0) / 1000)
  } catch {
    // Not worth stopping the game for.
  }
}

/** `rate`: how many times as fast as usual, for the dice. A recording has only one speed. */
export function playSound(sound: Sound, delayMs = 0, rate = 1): void {
  const file = RECORDINGS[sound]
  const recording = file && recordings.get(file)
  schedule(delayMs, recording ? (at) => replay(sound, recording, at) : (at) => RECIPES[sound](at, rate))
}

const lastStarts = new Map<AudioBuffer, number>()

function replay(sound: Sound, recording: AudioBuffer, at: number): void {
  // Several sounds share a file. When they come together, it would only be louder.
  if (Math.abs(at - (lastStarts.get(recording) ?? -1)) < 0.05) return
  lastStarts.set(recording, at)
  const source = context!.createBufferSource()
  source.buffer = recording
  source.start(at)
  const gain = context!.createGain()
  source.connect(gain).connect(output)
  tidyUp(source, gain)
  const left = HUSHED[sound]
  if (left === undefined) return
  cutFanfare()
  fanfare = { source, gain }
  hush(left, at - context!.currentTime, recording.duration)
}

/** A wooden figure hops along: every step is one knock, and each a little brighter than the one before. */
export function playHops(count: number, hopMs: number, delayMs: number): void {
  schedule(delayMs, (at) => {
    for (let i = 0; i < count; i++) {
      // A hop ends with a moment on the ground.
      const [hit, pitch] = [at + ((i + 0.88) * hopMs) / 1000, 560 * 1.025 ** Math.min(i, 12)]
      tone(hit, [pitch, pitch * 0.68], 0.06, 0.5, 'triangle')
      hiss(hit, [1900, 1400], 0.025, 0.3)
    }
  })
}

const NUMBERS = ['Hai', 'Ba', 'Bốn', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười', 'Mười một', 'Mười hai']

/** Calls out a roll, on devices that have a Vietnamese voice: any other one would make a mess of it. Returns how to call it off. */
export function callOut([a, b]: readonly [number, number], delayMs = 0): () => void {
  const timer = setTimeout(() => {
    if (!loudness.effects || isHidden()) return
    try {
      const voice = speechSynthesis.getVoices().find(({ lang }) => /^vi([-_]|$)/i.test(lang))
      if (!voice) return
      const words = new SpeechSynthesisUtterance(`${NUMBERS[a + b - 2]}!${a === b ? ' Đổ đôi!' : ''}`)
      Object.assign(words, { voice, lang: 'vi-VN', rate: 1.1, volume: 0.8 * loudness.effects })
      // Rather nothing about the roll before than something late.
      speechSynthesis.cancel()
      speechSynthesis.speak(words)
    } catch {
      // The dice can be read as well.
    }
  }, delayMs)
  return () => clearTimeout(timer)
}
