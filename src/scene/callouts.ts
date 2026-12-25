import { MathUtils, Object3D, Vector3, type PerspectiveCamera } from 'three'
import type { DiceSet } from '../engine/types'

// Whatever is written above the board. The scene says what there is and which point it belongs to. The browser draws it
// (see `BoardCalloutOverlay`), so that letters are sharp on every screen and a price can be a real button.

const { clamp } = MathUtils

export type CalloutLook =
  /** A price tag: what the owner of a tile can sell or pawn there. */
  | { kind: 'DEAL'; tile: number; isSale: boolean; gain: string }
  /** Where a figure is about to come down. */
  | { kind: 'LANDING'; text: string; color: string; isPerilous: boolean }
  /** Money that has just come in. */
  | { kind: 'GAIN'; text: string }
  | { kind: 'SUM'; sum: number; isDouble: boolean; set: DiceSet }

/** From one edge of the screen to a callout. */
const MARGIN = 4
/** From the side of a callout to the middle of its tip. */
const TIP_INSET = 13
/** What is raised comes before all of them. */
const RANKS: Record<CalloutLook['kind'], number> = { DEAL: 0, LANDING: 10_000, SUM: 20_000, GAIN: 40_000 }
const RAISED = 30_000

/** Where a price tag can go when there is another one in its way: to a side of its tip, or up on a longer stem. */
const PLACES = [0, 1, 2, 3].flatMap((stem) => [1, 0, -1].map((side) => ({ stem, side })))
/** What it takes to do so, in square pixels that would be hidden otherwise. */
const COST = { stem: 260, side: 90, move: 220 }

interface Box {
  left: number
  top: number
  width: number
  height: number
}

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top))

let count = 0

export class Callout {
  readonly id = ++count
  readonly look: CalloutLook
  /** What its tip points at. */
  readonly anchor = new Object3D()
  opacity = 1
  /** From -1 to 1: rather to the left or to the right of its anchor than in the middle. */
  lean = 0
  /** Larger than the others and in front of them. */
  isRaised = false
  /** One of `PLACES`. */
  private at = PLACES[0]
  private tip = { x: 0, y: 0 }
  /** While it is not raised, so that nothing else has to make room when it is. */
  private rest = { width: 0, height: 0 }
  private element: HTMLElement | null = null
  /** How far it has moved out of the way of something else. Null until there has been something to look at. */
  private dodge: { x: number; y: number } | null = null

  constructor(look: CalloutLook) {
    this.look = look
  }

  /** For the `ref` of its element, which is placed without asking React. */
  attach = (element: HTMLElement | null): void => {
    this.element = element
  }

  /** How far down on the screen its place is. */
  get height(): number {
    return this.tip.y
  }

  /** Reads everything that `place` needs to know. */
  measure(camera: PerspectiveCamera, { width, height }: Screen): void {
    const { x, y } = this.anchor.getWorldPosition(new Vector3()).project(camera)
    this.tip = { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height }
    if (this.element && !(this.isRaised && this.rest.width)) {
      this.rest = { width: this.element.offsetWidth, height: this.element.offsetHeight }
    }
  }

  /** Chooses the place where it hides the least of those that have one already, and returns it. */
  settle(taken: readonly Box[], screen: Screen): Box {
    const boxes = PLACES.map((at) => this.boxAt(at, this.rest, screen))
    const costs = PLACES.map(({ stem, side }, i) => {
      const hidden = taken.reduce((sum, box) => sum + overlap(box, boxes[i]), 0)
      return hidden + stem * COST.stem + (1 - side) * COST.side + (PLACES[i] === this.at ? 0 : COST.move)
    })
    const best = costs.indexOf(Math.min(...costs))
    this.at = PLACES[best]
    return boxes[best]
  }

  /** Moves above `note`, or beside it if there is no room, once and for all: it must not jump about while the camera moves. */
  clear(note: Callout, screen: Screen): void {
    if (this.dodge || !this.rest.width || !note.rest.width) return
    const [own, other] = [this, note].map((callout) => callout.boxAt(PLACES[0], callout.rest, screen))
    this.dodge = { x: 0, y: 0 }
    if (!overlap(own, other)) return
    const up = own.top + own.height - other.top + MARGIN
    const [left, right] = [other.left - own.width - own.left - MARGIN, other.left + other.width - own.left + MARGIN]
    const fits = (x: number) => own.left + x >= MARGIN && own.left + x + own.width <= screen.width - MARGIN
    if (own.top - up >= screen.top) this.dodge.y = -up
    else this.dodge.x = [left, right].filter(fits).sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0
  }

  place(screen: Screen): void {
    const { element, look, isRaised, tip, at } = this
    if (!element) return
    const size = isRaised ? { width: element.offsetWidth, height: element.offsetHeight } : this.rest
    const { left, top, width, height } = this.boxAt(at, size, screen)
    const { style } = element
    style.transform = `translate3d(${left}px, ${top}px, 0)`
    style.opacity = `${this.opacity}`
    // Like things that stand on the board: the nearer ones in front, also of the stems of those behind them.
    style.zIndex = `${isRaised ? RAISED : RANKS[look.kind] + Math.round(clamp(tip.y, 0, 9000))}`
    style.setProperty('--tip', `${Math.round(clamp(tip.x - left, TIP_INSET, Math.max(width - TIP_INSET, TIP_INSET)))}px`)
    style.setProperty('--stem', `${Math.max(Math.round(tip.y - top - height), 0)}px`)
    element.toggleAttribute('data-raised', isRaised)
  }

  /** On whole pixels, for letters in between two of them are blurred. */
  private boxAt({ stem, side }: (typeof PLACES)[number], { width, height }: Pick<Box, 'width' | 'height'>, screen: Screen): Box {
    const { tip, lean, rest } = this
    const { x, y } = this.dodge ?? { x: 0, y: 0 }
    const room = Math.max(screen.width - width - MARGIN, MARGIN)
    const left = Math.round(clamp(tip.x + x - width / 2 + lean * side * (width / 2 - TIP_INSET), MARGIN, room))
    return { left, top: Math.round(Math.max(tip.y + y - height - stem * rest.height * 0.85, screen.top)), width, height }
  }
}

export interface Screen {
  width: number
  height: number
  /** Above this, there are other things in front of the board. */
  top: number
}

/** All that there are at the moment, for React to draw. It is only told when one comes or goes. */
export class Callouts {
  private all: readonly Callout[] = []
  private readonly listeners = new Set<() => void>()

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  list = (): readonly Callout[] => this.all

  hang(look: CalloutLook, parent: Object3D, at: Vector3): Callout {
    const callout = new Callout(look)
    callout.anchor.position.copy(at)
    parent.add(callout.anchor)
    this.change([...this.all, callout])
    return callout
  }

  take(callout: Callout | null): void {
    if (!callout) return
    callout.anchor.removeFromParent()
    this.change(this.all.filter((one) => one !== callout))
  }

  /** Before every frame. */
  place(camera: PerspectiveCamera, screen: Screen): void {
    if (this.all.length === 0) return
    camera.updateMatrixWorld()
    // All of the reading before any of the writing, so that the browser works out the layout only once.
    for (const callout of this.all) callout.measure(camera, screen)
    const those = (kind: CalloutLook['kind']) => this.all.filter(({ look }) => look.kind === kind)
    // The sum of the dice is gone in a moment, so it is the one to make room for where the figure is going.
    for (const sum of those('SUM')) for (const note of those('LANDING')) sum.clear(note, screen)
    const tags = those('DEAL').sort((a, b) => b.height - a.height)
    const taken: Box[] = []
    for (const tag of tags) taken.push(tag.settle(taken, screen))
    for (const callout of this.all) callout.place(screen)
  }

  private change(all: readonly Callout[]): void {
    this.all = all
    for (const listener of this.listeners) listener()
  }
}
