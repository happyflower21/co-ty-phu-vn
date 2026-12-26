import { describe, expect, it } from 'vitest'
import { barSeconds, notesOf, strike, type Music } from '../folkTunes'

const bars = (music: Music, isTense = false) => Array.from({ length: 16 }, (_, bar) => notesOf(music, bar, isTense, () => 0.5))

describe('the pieces that are made here', () => {
  it.each(['lobby', 'match'] as const)('%s: stays on the five notes, in time, and starts anew after its last bar', (music) => {
    // How far a pitch is above some C, in half steps. The block of wood has no real pitch.
    const steps = bars(music).flat().filter(({ voice }) => voice !== 'BLOCK').map(({ pitch }) => ((Math.round(12 * Math.log2(pitch / 261.63)) % 12) + 12) % 12)
    // The fifth above a root may leave them for the B above the E.
    expect(steps.filter((step) => ![0, 2, 4, 7, 9, 11].includes(step))).toEqual([])
    for (const { at, pitch, volume } of bars(music).flat()) {
      expect(at >= 0 && at < 4).toBe(true)
      expect(pitch).toBeGreaterThan(60)
      expect(volume > 0 && volume <= 1).toBe(true)
    }
    expect(notesOf(music, 16, false, () => 0.5)).toEqual(notesOf(music, 0, false, () => 0.5))
  })

  it('hurries towards the end of a match, but never in the lobby', () => {
    expect(60 / (barSeconds('lobby', false) / 4)).toBeCloseTo(88)
    expect(60 / (barSeconds('match', false) / 4)).toBeCloseTo(112)
    expect(barSeconds('match', true)).toBeLessThan(barSeconds('match', false))
    expect(barSeconds('lobby', true)).toBe(barSeconds('lobby', false))
    expect(bars('match', true).flat().length).toBeGreaterThan(bars('match').flat().length)
  })

  it('leave nothing behind once a note has died away', () => {
    interface Node {
      isThere: boolean
      stopsAt: number
      onended?: () => void
    }
    const nodes: Node[] = []
    const make = () => {
      const curve = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }
      const node = {
        ...{ isThere: true, stopsAt: 0, gain: curve, frequency: curve, start() {} },
        connect: (next: unknown) => next,
        disconnect: () => (node.isThere = false),
        stop: (at: number) => (node.stopsAt = at),
      }
      nodes.push(node)
      return node
    }
    const context = { createOscillator: make, createGain: make, createBiquadFilter: make }
    for (const note of notesOf('lobby', 0, false, () => 0.5)) strike(context as unknown as AudioContext, make() as unknown as AudioNode, note, 0)
    const [filter] = nodes.slice(1)
    const sources = nodes.filter(({ stopsAt }) => stopsAt > 0).sort((a, b) => a.stopsAt - b.stopsAt)
    sources[0].onended!()
    // The other parts still sound through it.
    expect(filter.isThere).toBe(true)
    for (const { onended } of sources) onended!()
    // All but the outputs, which are not theirs.
    expect(nodes.filter(({ isThere }) => isThere)).toHaveLength(notesOf('lobby', 0, false, () => 0.5).length)
  })
})
