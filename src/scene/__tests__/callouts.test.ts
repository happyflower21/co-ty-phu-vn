import { Group, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Callouts } from '../callouts'

/** Just enough of an element to be moved. */
const element = (width: number, height: number) => {
  const vars: Record<string, string> = {}
  const style = { transform: '', opacity: '', zIndex: '', setProperty: (name: string, value: string) => void (vars[name] = value) }
  return { offsetWidth: width, offsetHeight: height, style, vars, toggleAttribute: vi.fn() }
}
const SCREEN = { width: 400, height: 300, top: 0 }
const camera = () => {
  const made = new PerspectiveCamera(50, SCREEN.width / SCREEN.height)
  made.position.z = 10
  return made
}
/** Hangs a tag there, and returns where its left upper corner and its tip end up. */
function placed(at: Vector3, lean = 0) {
  const callouts = new Callouts()
  const callout = callouts.hang({ kind: 'GAIN', text: '+30k' }, new Group(), at)
  const card = element(101, 40)
  callout.lean = lean
  callout.attach(card as unknown as HTMLElement)
  callouts.place(camera(), SCREEN)
  const [left, top] = card.style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number)
  return { left, top, tip: left + parseFloat(card.vars['--tip']) }
}

describe('what is written above the board', () => {
  it('stands above its place, on whole pixels, with its tip on the point', () => {
    expect(placed(new Vector3())).toEqual({ left: 150, top: 110, tip: 200 })
    const { left, tip } = placed(new Vector3(), -1)
    expect([left, tip]).toEqual([112, 200])
  })

  it('stays on the screen, and still points at its place', () => {
    const { left, tip } = placed(new Vector3(-5.9, 0, 0))
    expect(left).toBe(4)
    expect(tip).toBeGreaterThan(left)
    expect(tip).toBeLessThan(40)
    expect(placed(new Vector3(5.9, 0, 0)).left).toBe(400 - 101 - 4)
  })

  it('puts prices next to each other, and leaves them there', () => {
    const callouts = new Callouts()
    const cards = [0, 0.3, 0.6].map((x, i) => {
      const tag = callouts.hang({ kind: 'DEAL', tile: 6 + i, isSale: true, gain: '+30k' }, new Group(), new Vector3(x, x / 2, 0))
      const card = element(100, 40)
      tag.lean = 1
      tag.attach(card as unknown as HTMLElement)
      return card
    })
    const places = () => cards.map(({ style }) => style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number))
    callouts.place(camera(), SCREEN)
    const before = places()
    for (const [i, [left, top]] of before.entries()) {
      for (const [x, y] of before.slice(i + 1)) expect(Math.abs(left - x) >= 100 || Math.abs(top - y) >= 34).toBe(true)
    }
    // Whoever is hovered over grows, but does not push the others around.
    cards[1].offsetWidth = 150
    callouts.list()[1].isRaised = true
    callouts.place(camera(), SCREEN)
    expect([places()[0], places()[2]]).toEqual([before[0], before[2]])
  })

  it('has the sum of the dice make room for the sign on the next tile, but only once, and in front of it', () => {
    const callouts = new Callouts()
    const [table, away] = [new Group(), new Group()]
    const [badge, sign] = [element(90, 80), element(150, 30)]
    const topOf = ({ style }: typeof badge) => +style.transform.match(/-?[\d.]+(?=px)/g)![1]
    callouts.hang({ kind: 'SUM', sum: 10, isDouble: true, set: 'CREAM' }, table, new Vector3()).attach(badge as unknown as HTMLElement)
    // Before there is a sign, it stands right above the dice.
    callouts.place(camera(), SCREEN)
    expect(topOf(badge)).toBe(150 - 80)
    callouts.hang({ kind: 'LANDING', text: '+10 · Thăm Tù', color: '', isPerilous: false }, away, new Vector3(-0.5, 0, 0)).attach(sign as unknown as HTMLElement)
    callouts.place(camera(), SCREEN)
    expect(topOf(badge) + 80).toBeLessThan(topOf(sign))
    expect(+badge.style.zIndex).toBeGreaterThan(+sign.style.zIndex)
    const before = topOf(badge)
    away.position.y = 2
    away.updateMatrixWorld()
    callouts.place(camera(), SCREEN)
    expect(topOf(badge)).toBe(before)
  })

  it('has it go to a side of that sign where there is no room above', () => {
    const callouts = new Callouts()
    const [badge, sign] = [element(60, 80), element(100, 30)]
    const [table, away] = [new Group(), new Group()]
    callouts.hang({ kind: 'SUM', sum: 10, isDouble: true, set: 'DRAGON' }, table, new Vector3()).attach(badge as unknown as HTMLElement)
    callouts.hang({ kind: 'LANDING', text: '+10 · Thăm Tù', color: '', isPerilous: false }, away, new Vector3(-0.5, 0, 0)).attach(sign as unknown as HTMLElement)
    callouts.place(camera(), { ...SCREEN, top: 60 })
    const [[left, top], [signLeft, signTop]] = [badge, sign].map(({ style }) => style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number))
    expect(top).toBeGreaterThanOrEqual(60)
    expect(top + 80).toBeGreaterThan(signTop)
    expect(left).toBeGreaterThanOrEqual(signLeft + 100)
  })

  it('never goes behind the panels at the top', () => {
    const callouts = new Callouts()
    const card = element(100, 40)
    callouts.hang({ kind: 'DEAL', tile: 6, isSale: true, gain: '+30k' }, new Group(), new Vector3(0, 4, 0)).attach(card as unknown as HTMLElement)
    callouts.place(camera(), { ...SCREEN, top: 60 })
    expect(card.style.transform).toContain('60px')
  })

  it('tells React only when something comes or goes', () => {
    const callouts = new Callouts()
    const listener = vi.fn()
    const stop = callouts.subscribe(listener)
    const parent = new Group()
    const one = callouts.hang({ kind: 'SUM', sum: 7, isDouble: false, set: 'CREAM' }, parent, new Vector3())
    const list = callouts.list()
    callouts.place(camera(), SCREEN)
    callouts.take(null)
    expect([callouts.list() === list, listener.mock.calls.length]).toEqual([true, 1])
    callouts.take(one)
    expect([callouts.list(), parent.children, listener.mock.calls.length]).toEqual([[], [], 2])
    stop()
    callouts.hang({ kind: 'GAIN', text: '+1k' }, parent, new Vector3())
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
