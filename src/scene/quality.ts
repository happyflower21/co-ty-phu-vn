// How much of the graphics card the three-dimensional pictures may take. Without three.js, because the menus ask here too.

/** From the least to the most work. */
export const QUALITIES = ['QUIET', 'BALANCED', 'FINEST'] as const
export type Quality = (typeof QUALITIES)[number]

export const QUALITY_NAMES: Record<Quality, string> = { QUIET: 'Êm máy', BALANCED: 'Cân bằng', FINEST: 'Đẹp nhất' }

export interface QualityLook {
  /** More pixels than this per CSS pixel cost much and show little. */
  pixelRatio: number
  shadowMap: number
  /** Pictures per second while something moves, and while only the river does. */
  fps: number
  restFps: number
  hasScenery: boolean
  /** Which graphics card a laptop with two of them is asked for. Counts from the next board on. */
  power: 'low-power' | 'default' | 'high-performance'
}

export const QUALITY_LOOKS: Record<Quality, QualityLook> = {
  QUIET: { pixelRatio: 1, shadowMap: 512, fps: 30, restFps: 20, hasScenery: false, power: 'low-power' },
  BALANCED: { pixelRatio: 1.5, shadowMap: 1024, fps: 60, restFps: 20, hasScenery: true, power: 'default' },
  FINEST: { pixelRatio: 2, shadowMap: 2048, fps: 60, restFps: 24, hasScenery: true, power: 'high-performance' },
}

/** Picks out of all the frames that a screen offers as many as are wanted, evenly spread. */
export class Pacer {
  private last = -Infinity

  /** To be asked in every frame. `time` is that of the frame, in milliseconds. */
  isDue(time: number, fps: number): boolean {
    const interval = 1000 / fps
    const since = time - this.last
    // The frames of a screen never come to the millisecond.
    if (since < interval - 1) return false
    // On the beat rather than from this frame on: a screen with 144 Hz would end up at 48 pictures instead of 60.
    const isNewBeat = since > 2 * interval || Math.abs(since - interval) < 1
    this.last = isNewBeat ? time : this.last + interval
    return true
  }
}
