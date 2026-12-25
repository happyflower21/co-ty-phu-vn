import { Euler, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { act, draw, edit, newGame, roll, setPlayer, skipTurn } from '../../engine/__tests__/helpers'
import { BOARD, JAIL_TILE } from '../../engine/boardData'
import type { GameState } from '../../engine/types'
import { DICE_MS } from '../../network/pace'
import {
  AIM_MS,
  BOARD_HALF,
  BOARD_YAW,
  CELL,
  CELL_SIZE,
  DIE_FACES,
  DIE_TURNS,
  frameBoard,
  landingSign,
  onTile,
  rollKey,
  SEA_HALF,
  spotOf,
  standingSpot,
  tileAt,
  TILE_DEPTH,
  walkKey,
  walkOf,
  type Point,
} from '../layout'
import { BASE_RADIUS } from '../modelsBuilder'

const TILES = BOARD.map((_, i) => i)
const Y = new Vector3(0, 1, 0)

/** From the board to the default view: x to the right, z towards the viewer. */
function seen({ x, z }: Point): Point {
  const world = new Vector3(x, 0, z).applyAxisAngle(Y, BOARD_YAW)
  return { x: world.x, z: world.z }
}

describe('the 40 tiles', () => {
  it('form a diamond with Xuất Phát at 6, Thăm Tù at 9, Đỗ Xe at 12 and Vào Tù at 3 o’clock', () => {
    const [go, jail, parking, goToJail] = [0, 10, 20, 30].map((i) => seen(spotOf(i)))
    expect(go.x).toBeCloseTo(0)
    expect(go.z).toBeGreaterThan(7)
    expect(jail.x).toBeLessThan(-7)
    expect(jail.z).toBeCloseTo(0)
    expect(parking.x).toBeCloseTo(0)
    expect(parking.z).toBeLessThan(-7)
    expect(goToJail.x).toBeGreaterThan(7)
    expect(goToJail.z).toBeCloseTo(0)
  })

  it('touch each other in walking order, without gaps or overlaps', () => {
    for (const i of TILES) {
      const [a, b] = [spotOf(i), spotOf((i + 1) % 40)]
      const isCornerNext = a.isCorner || b.isCorner
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(isCornerNext ? (1 + TILE_DEPTH) / 2 : 1)
    }
  })

  it('are found again from any point on them', () => {
    for (const i of TILES) {
      const spot = spotOf(i)
      const [right, down] = spot.isCorner ? [0.5, 0.5] : [0.49, 0.79]
      for (const [u, v] of [[0, 0], [right, down], [-right, down], [right, -down], [-right, -down]]) {
        expect(tileAt(onTile(spot, u, v)), `tile ${i} at ${u}, ${v}`).toBe(i)
      }
    }
  })

  it('leave the sea and everything beyond the edge without a tile', () => {
    expect(tileAt({ x: 0, z: 0 })).toBeNull()
    expect(tileAt({ x: SEA_HALF - 0.01, z: 1 - SEA_HALF })).toBeNull()
    expect(tileAt({ x: 0, z: BOARD_HALF + 0.01 })).toBeNull()
    expect(tileAt({ x: -BOARD_HALF - 0.01, z: BOARD_HALF })).toBeNull()
  })

  it('can all be read from the default view, with the color strip on the inner edge', () => {
    for (const i of TILES) {
      const spot = spotOf(i)
      const middle = seen(spot)
      const below = seen(onTile(spot, 0, 1))
      // The bottom of the text points at the viewer, at most 45° to either side.
      expect(below.z - middle.z, `tile ${i}`).toBeGreaterThan(0.7)
      if (spot.isCorner) continue
      const strip = onTile(spot, 0, (spot.inner * TILE_DEPTH) / 2)
      expect(Math.max(Math.abs(strip.x), Math.abs(strip.z)), `tile ${i}`).toBeCloseTo(SEA_HALF)
    }
  })
})

describe('figures at rest', () => {
  const PRISONER = { position: JAIL_TILE, inJail: true, bankrupt: false }
  const at = (...tiles: number[]) => tiles.map((position) => ({ position, inJail: false, bankrupt: false }))

  it('stand on their own tile, also in a crowd', () => {
    for (const i of TILES) {
      for (let count = 1; count <= 4; count++) {
        const players = at(...Array.from({ length: count }, () => i))
        const spots = players.map((_, seat) => standingSpot(players, seat))
        for (const spot of spots) expect(tileAt(spot), `${count} on tile ${i}`).toBe(i)
        for (const [a, first] of spots.entries()) {
          for (const second of spots.slice(a + 1)) {
            expect(Math.hypot(first.x - second.x, first.z - second.z), `${count} on tile ${i}`).toBeGreaterThan(0.45)
          }
        }
      }
    }
  })

  it('make room for neighbours only: not for the bankrupt, nor for those on the other side of the bars', () => {
    const alone = standingSpot(at(7), 0)
    expect(standingSpot([...at(7), ...at(8)], 0)).toEqual(alone)
    expect(standingSpot([...at(7), { position: 7, inJail: false, bankrupt: true }], 0)).toEqual(alone)
    expect(standingSpot(at(7, 7), 0)).not.toEqual(alone)

    const table = [{ ...PRISONER }, ...at(JAIL_TILE)]
    expect(standingSpot(table, 0)).toEqual(standingSpot([PRISONER], 0))
  })

  it('are behind bars in jail and clear of them on a visit, however many there are', () => {
    const cell = onTile(spotOf(JAIL_TILE), ...CELL)
    /** From the middle of the cell, which stands square to the board, to the farther of two walls. */
    const reach = ({ x, z }: Point) => Math.max(Math.abs(x - cell.x), Math.abs(z - cell.z))
    for (let inside = 0; inside <= 4; inside++) {
      const table = [...Array.from({ length: inside }, () => PRISONER), ...at(...Array.from({ length: 4 - inside }, () => JAIL_TILE))]
      for (const [seat, { inJail }] of table.entries()) {
        const place = reach(standingSpot(table, seat))
        if (inJail) expect(place, `prisoner ${seat} of ${inside}`).toBeLessThan(CELL_SIZE / 2 - BASE_RADIUS)
        else expect(place, `visitor ${seat - inside}`).toBeGreaterThan(CELL_SIZE / 2 + BASE_RADIUS)
      }
    }
  })
})

describe('walks', () => {
  const rolled = (position: number, dice: [number, number]): GameState => {
    const pips = [...dice]
    const start = setPlayer(newGame(2), 'a', { position })
    return act(start, { type: 'ROLL_DICE', playerId: 'a' }, () => (pips.shift()! - 0.5) / 6)
  }

  it('lead tile by tile to where the engine then puts the figure', () => {
    for (const [position, dice] of [[0, [1, 2]], [35, [6, 5]], [39, [2, 3]]] as const) {
      const moving = rolled(position, [...dice])
      const walk = walkOf(moving)!
      expect(walk.hasDice).toBe(true)
      expect(walk.tiles).toHaveLength(dice[0] + dice[1])
      expect(walk.tiles[0]).toBe((position + 1) % 40)
      expect(walk.totalMs).toBeCloseTo(DICE_MS + AIM_MS + walk.tiles.length * walk.hopMs)
      const arrived = walk.tiles.at(-1)!
      if (BOARD[arrived].kind === 'STREET') {
        expect(act(moving, { type: 'FINISH_MOVE', playerId: 'a' }).players[0].position).toBe(arrived)
      }
    }
  })

  it('go backwards and skip the dice when a card says so', () => {
    const back = draw(newGame(2), 'CHANCE', (effect) => effect.kind === 'MOVE_BY')
    expect(back.phase).toBe('MOVING')
    expect(walkOf(back)).toMatchObject({ hasDice: false, tiles: [21, 20, 19] })
  })

  it('never take more than a few seconds, however far a card sends the figure', () => {
    const far = edit(rolled(0, [1, 2]), (s) => void (s.pendingSteps = 39))
    expect(walkOf(far)!.totalMs).toBeLessThan(7000)
  })

  it('exist only while the engine waits for one', () => {
    for (const s of [newGame(2), roll(newGame(2), 1, 2)]) expect([walkOf(s), walkKey(s)]).toEqual([null, null])
  })

  it('have a key that lasts until they are over, and is not that of the walk which a card then asks for', () => {
    const first = rolled(19, [1, 2])
    // The same walk, seen after a reload and after something else has changed.
    expect(walkKey(edit(first, (s) => void (s.players[1].cash += 1)))).toBe(walkKey(first))
    const second = draw(newGame(2), 'CHANCE', (effect) => effect.kind === 'MOVE_BY')
    expect(rollKey(second)).toBe(rollKey(first))
    expect(walkKey(second)).not.toBe(walkKey(first))
  })
})

describe('the sign above a landing', () => {
  const heading = (tile: number, steps: number, change: (d: GameState) => void = () => {}) =>
    landingSign(edit(newGame(2), (d) => {
      Object.assign(d, { phase: 'MOVING', pendingSteps: steps, dice: [1, 2] })
      d.players[0].position = (tile - steps + 40) % 40
      change(d)
    }))

  it.each<[string, ReturnType<typeof heading>, text: string, isPerilous: boolean, leadsToJail: boolean]>([
    ['a street', heading(13, 8), '+8 · Hội An', false, false],
    ['a visit to the jail', heading(10, 3), '+3 · Thăm Tù', false, false],
    ['Vào Tù', heading(30, 5), 'Vào Tù', true, true],
    ['three steps back', heading(19, -3), '−3 · Đà Lạt', false, false],
    ['a hotel of somebody else', heading(13, 8, (d) => void Object.assign(d.properties[13], { ownerId: 'b', level: 3 })), 'Hội An · -460k', true, false],
    ['a cheap plot of somebody else', heading(13, 8, (d) => void (d.properties[13].ownerId = 'b')), '+8 · Hội An', false, false],
    ['a tax', heading(4, 3), 'Thuế Thu Nhập · -200k', true, false],
    ['a hotel without power', heading(13, 8, (d) => void Object.assign(d.properties[13], { ownerId: 'b', level: 3, blackoutUntil: 99 })), '+8 · Hội An', false, false],
    ['a hotel of your own', heading(13, 8, (d) => void Object.assign(d.properties[13], { ownerId: 'a', level: 3 })), '+8 · Hội An', false, false],
    ['no walk at all', landingSign(newGame(2)), 'Vào Tù', true, true],
  ])('warns of %s when it should', (_, sign, text, isPerilous, leadsToJail) => {
    expect(sign).toEqual({ text, isPerilous, leadsToJail })
  })
})

describe('rolls', () => {
  it('have a key of their own, which other actions leave alone', () => {
    const fresh = newGame(2)
    expect(rollKey(fresh)).toBeNull()
    // Tile 1 + 1 = 2 would draw a card, so the figure starts where both doubles end on streets.
    const first = roll(setPlayer(fresh, 'a', { position: 4 }), 1, 1)
    const declined = act(act(first, { type: 'BUY_PROPERTY', playerId: 'a' }), {
      type: 'MORTGAGE',
      tile: 6,
      playerId: 'a',
    })
    expect(rollKey(declined)).toBe(rollKey(first))
    const second = roll(declined, 1, 1)
    expect(rollKey(second)).not.toBe(rollKey(first))
    // The state still has the old dice then, but nobody has thrown them.
    expect(rollKey(skipTurn(second))).toBeNull()
  })
})

describe('dice', () => {
  it('show the rolled value on top', () => {
    for (const { value, normal } of DIE_FACES) {
      const [x, z] = DIE_TURNS[value]
      const turned = new Vector3(...normal).applyEuler(new Euler(x, 0, z))
      expect(turned.y, `value ${value}`).toBeCloseTo(1)
    }
  })

  it('have opposite faces that add up to seven', () => {
    for (const { value, normal } of DIE_FACES) {
      const opposite = DIE_FACES.find((face) => normal.every((n, i) => face.normal[i] + n === 0))!
      expect(value + opposite.value).toBe(7)
    }
  })
})

describe('the camera', () => {
  it('gets as close as the panels allow, and centres the board between them', () => {
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, z]) => new Vector3(x * 9, 0, z * 9))
    for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844]]) {
      const camera = new PerspectiveCamera(30)
      const insets = { top: 70, right: 10, bottom: 90, left: 20 }
      const { distance, shift } = frameBoard(camera, { theta: 0, phi: 0.8 }, corners, { width, height }, insets)
      camera.position.setFromSphericalCoords(distance, 0.8, 0)
      camera.lookAt(0, 0, 0)
      camera.setViewOffset(width, height, -shift.x, -shift.y, width, height)
      camera.updateMatrixWorld()
      const seenAt = corners.map((corner) => {
        const { x, y } = corner.clone().project(camera)
        return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height }
      })
      const [xs, ys] = [seenAt.map(({ x }) => x), seenAt.map(({ y }) => y)]
      const margins = [
        Math.min(...xs) - insets.left,
        width - insets.right - Math.max(...xs),
        Math.min(...ys) - insets.top,
        height - insets.bottom - Math.max(...ys),
      ]
      for (const margin of margins) expect(margin, `${width}x${height}`).toBeGreaterThan(-0.5)
      expect(margins[0]).toBeCloseTo(margins[1], 0)
      expect(margins[2]).toBeCloseTo(margins[3], 0)
      expect(Math.min(...margins)).toBeLessThan(1)
    }
  })
})
