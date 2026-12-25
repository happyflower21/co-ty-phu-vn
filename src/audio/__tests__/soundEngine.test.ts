import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DICE_BOUNCES, DICE_MS } from '../../network/pace'
import { DICE_SETS } from '../../network/protocol'

type Engine = typeof import('../soundEngine')
const MUTE = { music: 0, effects: 0 }

const files = vi.hoisted(() => new Set<string>())
vi.mock('../../assets/dropIns', () => ({ dropIn: (path: string) => (files.has(path) ? path : null) }))

let engine: Engine
let touch: () => void
/** After `document.visibilityState` has changed. */
let show: () => void

/** A fresh engine in a page that has whatever is in `browser`. */
async function open(browser: Record<string, unknown>) {
  const [touches, shows]: (() => void)[][] = [[], []]
  vi.stubGlobal('addEventListener', (type: string, listener: () => void) => (type === 'visibilitychange' ? shows : touches).push(listener))
  for (const [name, value] of Object.entries(browser)) vi.stubGlobal(name, value)
  vi.resetModules()
  engine = await import('../soundEngine')
  engine.prepareSound()
  touch = () => touches.forEach((listener) => listener())
  show = () => shows.forEach((listener) => listener())
}

/** Notes down when every oscillator and every burst of noise starts. */
function fakeAudio() {
  const starts: number[] = []
  const contexts: { state: string; currentTime: number }[] = []
  const node = (): object =>
    new Proxy({ connect: (next: object) => next, start: (at: number) => starts.push(at), stop: () => {} } as Record<string, unknown>, {
      get: (known, key: string) => (known[key] ??= { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, value: 0 }),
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
    createMediaElementSource = node
    createBuffer = () => ({ getChannelData: () => new Float32Array(100) })
    resume = async () => void (this.state = 'running')
    suspend = async () => void (this.state = 'suspended')
    constructor() {
      contexts.push(this)
    }
  }
  return { AudioContext, starts, contexts }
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
  files.clear()
})

describe('sound', () => {
  it('never gets in the way of a browser that has neither sound nor a voice', async () => {
    await open({})
    touch()
    engine.playSound('FANFARE')
    engine.playHops(5, 290, 0)
    engine.callOut([3, 3])
    engine.playMusic('lobby')
    engine.setLoudness(MUTE)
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
    engine.setLoudness(MUTE)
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

describe('recordings', () => {
  /** A page with these files, and what is played from them: which, from when, until when if it is cut off, and every volume that something fades to. */
  const broken = new Set<string>()
  async function withFiles(...names: string[]) {
    for (const name of names) files.add(`audio/${name}.mp3`)
    const asked: string[] = []
    const played: [name: string, at: number][] = []
    const stopped: typeof played = []
    const volumes: number[] = []
    const { AudioContext, starts, contexts } = fakeAudio()
    class Recorder extends AudioContext {
      decodeAudioData = async (bytes: string) => {
        if (broken.has(bytes)) throw new Error('not a sound')
        return { name: bytes, duration: 4 }
      }
      createBufferSource = () => {
        const source = { buffer: null as { name?: string } | null, connect: (next: object) => next, start: (at: number) => (source.buffer?.name ? played.push([source.buffer.name, at]) : starts.push(at)), stop: (at: number) => source.buffer?.name && stopped.push([source.buffer.name, at]) }
        return source as never
      }
    }
    class Audio {
      play = async () => {}
      pause = () => {}
    }
    await open({
      Audio,
      AudioContext: class extends Recorder {
        createGain = () => ({ gain: { value: 0, cancelScheduledValues() {}, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime: (to: number) => volumes.push(+to.toFixed(3)) }, connect: (next: object) => next }) as never
      },
      fetch: async (url: string) => (asked.push(url), { arrayBuffer: async () => url }),
    })
    touch()
    await vi.advanceTimersByTimeAsync(0)
    return { asked, played, stopped, volumes, starts, contexts }
  }

  it('take the place of what is made here, and nobody asks for those that are not there', async () => {
    const { asked, played, starts } = await withFiles('sfx-coins', 'sfx-dice')
    expect(asked.sort()).toEqual(['audio/sfx-coins.mp3', 'audio/sfx-dice.mp3'])
    engine.playSound('COIN')
    engine.playSound('DICE_WOOD', 500)
    expect(played).toEqual([['audio/sfx-coins.mp3', 10], ['audio/sfx-dice.mp3', 10.5]])
    expect(starts).toEqual([])
    engine.playSound('WHISTLE')
    engine.playSound('DICE_CERAMIC')
    expect(played).toHaveLength(2)
    expect(starts.length).toBeGreaterThan(0)
  })

  it('are heard once when two sounds come together that share one', async () => {
    const { played } = await withFiles('sfx-drum')
    engine.playSound('BELL')
    engine.playSound('DRUM')
    engine.playSound('CHIME', 2500)
    expect(played.map(([, at]) => at)).toEqual([10, 12.5])
  })

  it('leave the sound that is made here when they are broken', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    broken.add('audio/sfx-card.mp3')
    const { played, starts } = await withFiles('sfx-jail', 'sfx-card')
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
    engine.playSound('PAPER')
    expect(starts.length).toBeGreaterThan(0)
    engine.playSound('WHISTLE')
    expect(played).toEqual([['audio/sfx-jail.mp3', 10]])
  })

  it('turn the music down for the start, and off for the winner, and bring it back', async () => {
    const { volumes } = await withFiles('bgm-match', 'fanfare-start', 'fanfare-win')
    engine.playMusic('match')
    expect(volumes).toEqual([0.3])
    engine.playSound('OPENING', 1000)
    vi.advanceTimersByTime(999)
    expect(volumes).toEqual([0.3])
    vi.advanceTimersByTime(1)
    expect(volumes).toEqual([0.3, 0.09])
    vi.advanceTimersByTime(4000)
    expect(volumes).toEqual([0.3, 0.09, 0.3])
    engine.playSound('FANFARE')
    vi.advanceTimersByTime(10)
    // The next one starts before the first is over: it alone decides when the music comes back.
    engine.playSound('OPENING', 2000)
    vi.advanceTimersByTime(5900)
    // Twice more to 0: that is each fanfare making way for the next one.
    expect(volumes).toEqual([0.3, 0.09, 0.3, 0, 0, 0, 0.09])
    vi.advanceTimersByTime(100)
    expect(volumes.at(-1)).toBe(0.3)
  })

  it('of a fanfare are cut off as soon as somebody leaves for the lobby, or for the next match', async () => {
    const { stopped, volumes, contexts } = await withFiles('bgm-lobby', 'bgm-match', 'fanfare-win')
    for (const [next, now] of [['lobby', 10], ['match', 20]] as const) {
      contexts[0].currentTime = now
      stopped.length = 0
      // The end of a match: the screen plays its fanfare, and only then does the music go.
      engine.playSound('FANFARE')
      engine.playMusic(null)
      vi.advanceTimersByTime(1000)
      expect(stopped).toEqual([])
      volumes.length = 0
      engine.playMusic(next)
      expect(stopped).toEqual([['audio/fanfare-win.mp3', now + 0.25]])
      // The fanfare goes down, and the music comes up at once instead of waiting for the other three seconds.
      expect(volumes).toEqual([0, 0.3])
      vi.advanceTimersByTime(5000)
      expect(volumes).toEqual([0, 0.3])
    }
  })

  it('of one fanfare make way for another', async () => {
    const { played, stopped } = await withFiles('fanfare-start', 'fanfare-win')
    engine.playSound('OPENING')
    engine.playSound('FANFARE')
    expect(played.map(([name]) => name)).toEqual(['audio/fanfare-start.mp3', 'audio/fanfare-win.mp3'])
    expect(stopped).toEqual([['audio/fanfare-start.mp3', 10.25]])
  })
})

describe('music', () => {
  /** Notes down which pieces are playing. */
  function fakePlayer() {
    const playing = new Set<string>()
    class Audio {
      loop = false
      url: string
      constructor(url: string) {
        this.url = url
      }
      play = async () => void playing.add(this.url)
      pause = () => void playing.delete(this.url)
    }
    return { Audio, playing }
  }
  const [LOBBY, MATCH] = ['audio/bgm-lobby.mp3', 'audio/bgm-match.mp3']

  it('starts with the first touch, changes with the screen, and stops when it is muted', async () => {
    const { Audio, playing } = fakePlayer()
    for (const file of [LOBBY, MATCH]) files.add(file)
    await open({ AudioContext: fakeAudio().AudioContext, Audio })
    engine.playMusic('lobby')
    expect([...playing]).toEqual([])
    touch()
    await vi.advanceTimersByTimeAsync(0)
    expect([...playing]).toEqual([LOBBY])

    engine.playMusic('match')
    // The old piece is still fading out.
    expect([...playing]).toEqual([LOBBY, MATCH])
    vi.advanceTimersByTime(500)
    expect([...playing]).toEqual([MATCH])

    // There and back before it has faded out: it must not be cut off.
    engine.playMusic('lobby')
    vi.advanceTimersByTime(200)
    engine.playMusic('match')
    vi.advanceTimersByTime(1000)
    expect([...playing]).toEqual([MATCH])

    engine.setLoudness({ music: 0, effects: 1 })
    vi.advanceTimersByTime(500)
    expect([...playing]).toEqual([])
  })

  it('starts with the first touch as well where the sound is running at once', async () => {
    const { Audio, playing } = fakePlayer()
    files.add(LOBBY)
    class Running extends fakeAudio().AudioContext {
      state = 'running'
    }
    await open({ AudioContext: Running, Audio })
    engine.playMusic('lobby')
    touch()
    expect([...playing]).toEqual([LOBBY])
  })

  it('is played live without its file, bar by bar, until something else is wanted', async () => {
    const { Audio, playing } = fakePlayer()
    const { AudioContext, starts, contexts } = fakeAudio()
    const listen = (seconds: number) => {
      starts.length = 0
      for (let ms = 0; ms < seconds * 1000; ms += 100) {
        contexts[0].currentTime += 0.1
        vi.advanceTimersByTime(100)
      }
      return starts.length
    }
    files.add(LOBBY)
    await open({ AudioContext, Audio })
    engine.playMusic('match')
    expect(contexts).toEqual([])
    touch()
    await vi.advanceTimersByTimeAsync(0)
    expect(listen(10)).toBeGreaterThan(40)
    expect(Math.min(...starts)).toBeGreaterThan(10)
    // The one from a file takes over.
    engine.playMusic('lobby')
    expect([...playing]).toEqual([LOBBY])
    listen(1)
    expect(listen(5)).toBe(0)
    engine.playMusic('match')
    expect(listen(5)).toBeGreaterThan(10)
    expect([...playing]).toEqual([])
    engine.setLoudness(MUTE)
    listen(1)
    expect(listen(5)).toBe(0)
  })

  it('stands still for as long as nobody can see the page', async () => {
    const { AudioContext, starts, contexts } = fakeAudio()
    const document = { visibilityState: 'visible' }
    await open({ AudioContext, document })
    engine.playMusic('lobby')
    touch()
    await vi.advanceTimersByTimeAsync(0)
    expect(starts.length).toBeGreaterThan(0)
    document.visibilityState = 'hidden'
    show()
    await vi.advanceTimersByTimeAsync(1000)
    expect(contexts[0].state).toBe('suspended')
    starts.length = 0
    contexts[0].currentTime += 5
    engine.playSound('COIN')
    await vi.advanceTimersByTimeAsync(5000)
    expect(starts).toEqual([])
    document.visibilityState = 'visible'
    show()
    await vi.advanceTimersByTimeAsync(0)
    expect(contexts[0].state).toBe('running')
    expect(starts.length).toBeGreaterThan(0)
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
    engine.setLoudness(MUTE)
    vi.runAllTimers()
    expect(local.said).toEqual([])
    expect(local.speechSynthesis.cancel).toHaveBeenCalled()
  })

  it('says nothing to a page that has been put aside or left in the meantime', async () => {
    const document = { visibilityState: 'visible' }
    const { said, ...voices } = fakeVoices('vi-VN')
    await open({ ...voices, document })
    engine.callOut([2, 3], 1000)
    document.visibilityState = 'hidden'
    show()
    // Cuts off what is being said right now.
    expect(voices.speechSynthesis.cancel).toHaveBeenCalled()
    vi.runAllTimers()
    document.visibilityState = 'visible'
    engine.callOut([2, 3], 1000)()
    vi.runAllTimers()
    expect(said).toEqual([])
  })
})
