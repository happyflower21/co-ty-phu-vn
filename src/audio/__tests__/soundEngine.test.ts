import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DICE_BOUNCES, DICE_MS } from '../../network/pace'
import { DICE_SETS } from '../../network/protocol'

type Engine = typeof import('../soundEngine')

let engine: Engine
let touch: () => void

/** A fresh engine in a page that has whatever is in `browser`. */
async function open(browser: Record<string, unknown>) {
  const listeners: (() => void)[] = []
  vi.stubGlobal('addEventListener', (_: string, listener: () => void) => listeners.push(listener))
  for (const [name, value] of Object.entries(browser)) vi.stubGlobal(name, value)
  vi.resetModules()
  engine = await import('../soundEngine')
  engine.prepareSound()
  touch = () => listeners.forEach((listener) => listener())
}

/** Notes down when every oscillator and every burst of noise starts. */
function fakeAudio() {
  const starts: number[] = []
  const node = (): object =>
    new Proxy({ connect: (next: object) => next, start: (at: number) => starts.push(at), stop: () => {} } as Record<string, unknown>, {
      get: (known, key: string) => (known[key] ??= { setValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 }),
    })
  class AudioContext {
    state = 'suspended'
    currentTime = 10
    sampleRate = 100
    destination = node()
    createGain = node
    createOscillator = node
    createBufferSource = node
    createBiquadFilter = node
    createBuffer = () => ({ getChannelData: () => new Float32Array(100) })
    resume = async () => void (this.state = 'running')
  }
  return { AudioContext, starts }
}

function fakeVoices(...langs: string[]) {
  const said: { text: string; voice: { lang: string } }[] = []
  const speechSynthesis = { getVoices: () => langs.map((lang) => ({ lang })), cancel: vi.fn(), speak: (words: never) => said.push(words) }
  class SpeechSynthesisUtterance {
    text: string
    constructor(text: string) {
      this.text = text
    }
  }
  return { speechSynthesis, SpeechSynthesisUtterance, said }
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('sound', () => {
  it('never gets in the way of a browser that has neither sound nor a voice', async () => {
    await open({})
    touch()
    engine.playSound('FANFARE')
    engine.playHops(5, 290, 0)
    engine.callOut([3, 3])
    engine.setSoundOn(false)
    vi.runAllTimers()
  })

  it('stays quiet until the page has been touched, and after it has been switched off', async () => {
    const { AudioContext, starts } = fakeAudio()
    await open({ AudioContext })
    engine.playSound('COIN')
    expect(starts).toEqual([])
    touch()
    engine.playSound('COIN')
    expect(starts.length).toBeGreaterThan(0)
    starts.length = 0
    engine.setSoundOn(false)
    engine.playSound('COIN')
    expect(starts).toEqual([])
  })

  it('knocks once per step, when the figure comes down', async () => {
    const { AudioContext, starts } = fakeAudio()
    await open({ AudioContext })
    touch()
    engine.playHops(3, 1000, 500)
    const knocks = [...new Set(starts.map((at) => Math.round(at * 100) / 100))]
    expect(knocks).toEqual([11.38, 12.38, 13.38])
  })

  it.each(DICE_SETS)('has the dice %s heard exactly when they are seen to hit the table', async (set) => {
    const { AudioContext, starts } = fakeAudio()
    await open({ AudioContext })
    touch()
    engine.playSound(`DICE_${set}`)
    // The first of the two is 90 ms ahead of the other, as on the board.
    const hits = DICE_BOUNCES.flatMap((share) => [90, 0].map((lead) => Math.round(10_000 + share * DICE_MS - lead)))
    expect(new Set(starts.map((at) => Math.round(at * 1000)))).toEqual(new Set(hits))
    expect(Math.max(...starts)).toBeLessThan(10 + DICE_MS / 1000)
  })
})

describe('calling out the dice', () => {
  it('names the sum and the double, in a Vietnamese voice only', async () => {
    const { said, ...voices } = fakeVoices('en-US', 'vi_VN', 'ja-JP')
    await open(voices)
    for (const dice of [[3, 3], [4, 6], [1, 1], [6, 6], [5, 6]] as const) engine.callOut(dice, 100)
    expect(said).toEqual([])
    vi.advanceTimersByTime(100)
    expect(said.map(({ text }) => text)).toEqual(['Sáu! Đổ đôi!', 'Mười!', 'Hai! Đổ đôi!', 'Mười hai! Đổ đôi!', 'Mười một!'])
    expect(said[0].voice.lang).toBe('vi_VN')
  })

  it('says nothing without such a voice, nor when the sound is off', async () => {
    const foreign = fakeVoices('en-US', 'fr-FR')
    await open(foreign)
    engine.callOut([2, 3])
    vi.runAllTimers()
    expect(foreign.said).toEqual([])
    const local = fakeVoices('vi-VN')
    await open(local)
    engine.callOut([2, 3], 1000)
    engine.setSoundOn(false)
    vi.runAllTimers()
    expect(local.said).toEqual([])
    expect(local.speechSynthesis.cancel).toHaveBeenCalled()
  })
})
