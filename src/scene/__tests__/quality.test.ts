import { describe, expect, it } from 'vitest'
import { Pacer, QUALITY_LOOKS } from '../quality'

/** How many pictures a second a screen with so many hertz gets to show, over ten seconds. */
function shown(hertz: number, fps: number, jitter = 0): number {
  const pacer = new Pacer()
  let count = 0
  for (let i = 0; i < hertz * 10; i++) if (pacer.isDue((i * 1000) / hertz + (i % 2) * jitter, fps)) count++
  return count / 10
}

describe('Pacer', () => {
  it.each([60, 75, 90, 120, 144, 165, 240, 300])('caps a screen with %i Hz at 60, 30 and 20 pictures a second', (hertz) => {
    for (const fps of [60, 30, 20]) {
      expect(shown(hertz, fps)).toBeGreaterThan(fps * 0.98)
      expect(shown(hertz, fps)).toBeLessThanOrEqual(fps + 0.1)
    }
  })

  it('leaves out none on a screen that is no faster, even when its frames come unevenly', () => {
    expect(shown(60, 60, 0.6)).toBe(60)
    expect(shown(50, 60)).toBe(50)
  })

  it('does not catch up after a break', () => {
    const pacer = new Pacer()
    pacer.isDue(0, 60)
    expect([5000, 5003, 5006].map((time) => pacer.isDue(time, 60))).toEqual([true, false, false])
  })

  it('shows the first picture of a movement at once', () => {
    const pacer = new Pacer()
    pacer.isDue(0, 20)
    expect([pacer.isDue(17, 20), pacer.isDue(20, 60)]).toEqual([false, true])
  })
})

it('never asks for more than 60 pictures a second, and for 20 to 24 at rest', () => {
  for (const { fps, restFps } of Object.values(QUALITY_LOOKS)) {
    expect(fps).toBeLessThanOrEqual(60)
    expect(restFps).toBeGreaterThanOrEqual(20)
    expect(restFps).toBeLessThanOrEqual(24)
  }
})
