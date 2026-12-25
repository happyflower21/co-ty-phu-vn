import { Box3, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3, type MeshBasicMaterial, type Object3D } from 'three'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cardId, draw, edit, newGame, own, roll, seededRng, setPlayer, skipTurn } from '../../engine/__tests__/helpers'
import { applyAdminAction } from '../../engine/adminActions'
import { OWNABLE_TILES } from '../../engine/boardData'
import type { DiceSet, GameState } from '../../engine/types'
import { nextAutoMove } from '../../network/autopilot'
import { DICE_BOUNCES, DICE_MS, SPOTLIGHT_MS } from '../../network/pace'
import { DICE_SETS } from '../../network/protocol'
import { RAIL_Y, SEA_Y } from '../boardBuilder'
import { AIM_MS, BANDS, BOARD_YAW, CLOCK, DIE_FACES, onTile, SEA_HALF, spotOf, standingSpot, TILE_DEPTH, tileAt, walkOf } from '../layout'
import { BASE_RADIUS, buildClock, buildFigure } from '../modelsBuilder'
import { mixPaints, type Paints } from '../paints'
import { Pieces } from '../pieces'
import { WARNING_INK, type Picks } from '../print'
import { lightIn } from '../sellPropertyHighlight'
import { VIEWS } from '../stage'

/** Whether there is a file for every model. Each holds a block that fills all of the room it can get. */
const drops = vi.hoisted(() => ({ areThere: false }))
vi.mock('../assetLoader', async (importReal) => {
  const real = await importReal<typeof import('../assetLoader')>()
  const modelOf: typeof real.modelOf = (_, size, ...rest) =>
    drops.areThere ? real.fitted(new Group().add(new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({ name: 'file' }))), size, ...rest) : null
  return { ...real, modelOf }
})

let paints: Paints

beforeAll(() => {
  vi.useFakeTimers()
  // Just enough of a browser to paint the textures, which nobody looks at here.
  const brush = new Proxy({}, { get: () => () => ({ width: 0, addColorStop: () => {} }) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => brush }) })
  vi.stubGlobal('Path2D', function () {
    return brush
  })
  vi.stubGlobal('ImageData', function (width: number, height: number) {
    return { data: new Uint8ClampedArray(width * height * 4) }
  })
  vi.stubGlobal('matchMedia', () => ({ matches: isCalm }))
  paints = mixPaints()
})

/** What the viewer has told their computer about motion. */
let isCalm = false
afterEach(() => {
  isCalm = false
  drops.areThere = false
})

/** What someone sees who opens the page now. */
function open(state: GameState): Pieces {
  const pieces = new Pieces(paints, state, 64)
  pieces.sync(state)
  return pieces
}

/** Returns whether anything is still moving afterwards. */
function wait(pieces: Pieces, ms: number): boolean {
  vi.advanceTimersByTime(ms)
  return pieces.animate(performance.now())
}

/** What a model is made of. Copies of one model share all of it. */
function shapesOf(model: Object3D): string[] {
  const shapes: string[] = []
  model.traverse((part) => part instanceof Mesh && shapes.push(part.geometry.uuid))
  return shapes
}

/** What is written above the board. */
const said = ({ callouts }: Pieces) => callouts.list().map(({ look }) => look)

const tileOf = (pieces: Pieces, seat: number) => tileAt(pieces.whereIs(seat))

const diceOf = (pieces: Pieces) => pieces.cup['dice']

/** The values on top of the dice, or undefined for one that stands on an edge. */
const shown = (pieces: Pieces) =>
  diceOf(pieces).map(
    ({ mesh }) => DIE_FACES.find(({ normal }) => new Vector3(...normal).applyQuaternion(mesh.quaternion).y > 0.999)?.value,
  )

describe('figures and dice', () => {
  it('from files stand right on the table, inside of a thin ring instead of our base', () => {
    drops.areThere = true
    const [figure, feet, ours] = [buildFigure(paints, 'CUB'), new Box3(), new Box3()]
    figure.updateMatrixWorld()
    figure.traverse((part) => part instanceof Mesh && (part.material.name === 'file' ? feet : ours).expandByObject(part))
    expect(feet.min.y).toBeCloseTo(0)
    expect(Math.hypot(feet.max.x, feet.max.z)).toBeLessThan(BASE_RADIUS - 0.03)
    expect(ours.max.y).toBeLessThan(0.01)
  })

  it('are always where the engine says by the time that a walk is reported to be over', () => {
    const rng = seededRng(5)
    const seen = new Set<string>()
    let s = newGame(4, { speedMode: true }, ['AGGRESSIVE', 'TRADER', 'CAUTIOUS', 'TRADER'])
    const pieces = open(s)
    for (let step = 0; step < 1500 && s.phase !== 'GAME_OVER'; step++) {
      const walk = walkOf(s)
      const seat = s.currentPlayerIndex
      if (walk) {
        seen.add(walk.hasDice ? 'roll' : 'card')
        wait(pieces, walk.startMs)
        // Nobody sets off before the dice lie still, or before the card has been read.
        expect([shown(pieces), tileOf(pieces, seat)], `step ${step}`).toEqual([s.dice, s.players[seat].position])
        wait(pieces, walk.tiles.length * walk.hopMs)
        expect(tileOf(pieces, seat), `step ${step}`).toBe(walk.tiles.at(-1))
      } else if (step % 3) {
        // The next state arrives while figures are still making room for each other.
        wait(pieces, 50)
      } else {
        wait(pieces, SPOTLIGHT_MS + 2000)
        for (const [i, { bankrupt, inJail }] of s.players.entries()) {
          seen.add(bankrupt ? 'bankrupt' : inJail ? 'jail' : 'free')
          expect(pieces['figures'][i].root.visible).toBe(!bankrupt)
          if (bankrupt) continue
          const [{ x, z }, spot] = [pieces.whereIs(i), standingSpot(s.players, i)]
          expect(Math.hypot(x - spot.x, z - spot.z), `player ${i} at step ${step}`).toBeLessThan(0.001)
        }
      }
      const { action } = nextAutoMove(s, new Set())!
      const [{ landsAt }] = diceOf(pieces)
      s = act(s, action, rng)
      pieces.sync(s)
      expect(diceOf(pieces)[0].landsAt !== landsAt, `dice thrown by ${action.type} at step ${step}`).toBe(action.type === 'ROLL_DICE')
    }
    expect([...seen].sort()).toEqual(['bankrupt', 'card', 'free', 'jail', 'roll'])
  })

  it('show all of a walk to someone who reloads in the middle, whatever else happens meanwhile', () => {
    const pips = [2, 3]
    const s = act(newGame(2), { type: 'ROLL_DICE', playerId: 'a' }, () => (pips.shift()! - 0.5) / 6)
    const { hopMs } = walkOf(s)!
    const pieces = open(s)
    expect(tileOf(pieces, 0)).toBe(0)
    wait(pieces, DICE_MS + AIM_MS + 2 * hopMs)
    expect(tileOf(pieces, 0)).toBe(2)
    pieces.sync(edit(s, (d) => void (d.players[1].cash += 1)))
    wait(pieces, 3 * hopMs)
    // The dust below a figure takes a little longer to settle.
    expect([wait(pieces, 700), shown(pieces), tileOf(pieces, 0)]).toEqual([false, [2, 3], 5])

    const later = open(act(s, { type: 'FINISH_MOVE', playerId: 'a' }))
    expect([wait(later, 0), shown(later), tileOf(later, 0)]).toEqual([false, [2, 3], 5])
  })
})

describe('the ghost of a landing', () => {
  const rolled = (s: GameState, ...pips: number[]) => act(s, { type: 'ROLL_DICE', playerId: 'a' }, () => (pips.shift()! - 0.5) / 6)
  /** The tiles with a ghost on them, and whether it is a red one. */
  const seen = (pieces: Pieces) =>
    pieces['landings'].flatMap(({ ghost }) => {
      const [{ root }, ring] = [ghost, ghost['ring']]
      if (!ring.visible) return []
      root.updateWorldMatrix(true, true)
      const { color } = ring.material as MeshBasicMaterial
      return [[tileAt(ring.getWorldPosition(new Vector3())), color.equals(new Color(WARNING_INK))]]
    })

  it('shows from the moment that the dice lie still until the figure stands there', () => {
    const [start, moving] = [newGame(2), rolled(newGame(2), 2, 3)]
    const { totalMs } = walkOf(moving)!
    const pieces = open(start)
    pieces.sync(moving)
    expect([wait(pieces, DICE_MS - 1), seen(pieces)]).toEqual([true, []])
    wait(pieces, AIM_MS / 2)
    // Nobody has set off yet.
    expect([tileOf(pieces, 0), seen(pieces)]).toEqual([0, [[5, false]]])
    expect(said(pieces)).toContainEqual({ kind: 'LANDING', text: '+5 · Ga Hà Nội', color: expect.any(String), isPerilous: false })
    pieces.sync(edit(moving, (d) => void (d.players[1].cash += 1)))
    expect(pieces['landings']).toHaveLength(1)
    wait(pieces, totalMs - DICE_MS - AIM_MS / 2 - 100)
    expect(seen(pieces)).toEqual([[5, false]])
    const [{ ghost }] = pieces['landings']
    pieces.sync(act(moving, { type: 'FINISH_MOVE', playerId: 'a' }))
    wait(pieces, 500)
    expect([wait(pieces, 500), seen(pieces), pieces['landings'], ghost.root.parent]).toEqual([false, [], [], null])
  })

  it('does not appear when a card from the dashboard sends somebody to where they already stand', () => {
    const start = newGame(2)
    const pieces = open(start)
    const sent = applyAdminAction(start, { type: 'ADMIN_TRIGGER_CARD', playerId: 'a', deck: 'CHANCE', cardId: cardId('CHANCE', (effect) => effect.kind === 'MOVE_TO' && effect.tile === 0) }, seededRng(1))
    expect(walkOf(sent)?.tiles).toEqual([])
    pieces.sync(sent)
    expect([wait(pieces, walkOf(sent)!.totalMs), seen(pieces), tileOf(pieces, 0)]).toEqual([false, [], 0])
  })

  it.each<[string, GameState, [tile: number, isRed: boolean][]]>([
    ['nobody who stays in jail', rolled(setPlayer(newGame(2), 'a', { position: 10, inJail: true }), 1, 2), []],
    ['the way out of jail', rolled(setPlayer(newGame(2), 'a', { position: 10, inJail: true }), 3, 3), [[16, false]]],
    ['the third double', rolled(edit(newGame(2), (d) => void (d.doublesCount = 2)), 2, 2), [[10, true]]],
    ['the way to Vào Tù', rolled(setPlayer(newGame(2), 'a', { position: 25 }), 2, 3), [[30, true]]],
    ['a card that sends back', draw(newGame(2), 'CHANCE', ({ kind }) => kind === 'MOVE_BY'), [[19, false]]],
    ['a card that sends to jail', draw(newGame(2), 'CHANCE', ({ kind }) => kind === 'GO_TO_JAIL'), [[10, true]]],
  ])('marks where it leads: %s', (_, state, expected) => {
    // Whoever draws a card has walked there before.
    const before = edit(state, (d) => {
      Object.assign(d, { pendingSteps: null, lastCard: null, news: [] })
      d.players[0].position = 22
    })
    const pieces = open(state.lastCard ? before : newGame(2))
    pieces.sync(state)
    wait(pieces, (state.lastCard ? SPOTLIGHT_MS : DICE_MS) + AIM_MS)
    expect(seen(pieces)).toEqual(expected)
  })

  it('is gone as soon as somebody else is on turn', () => {
    const moving = rolled(newGame(2), 2, 3)
    const pieces = open(newGame(2))
    pieces.sync(moving)
    wait(pieces, DICE_MS + AIM_MS)
    pieces.sync(edit(skipTurn(newGame(2)), (d) => void (d.players[0].position = 5)))
    wait(pieces, 300)
    expect([seen(pieces), pieces['landings'], said(pieces)]).toEqual([[], [], [{ kind: 'SUM', sum: 5, isDouble: false, set: 'CREAM' }]])
  })
})

describe('tiles to choose from', () => {
  const PICKS: Picks = new Map([[6, { isSale: true, gain: '+110k' }], [8, { isSale: false, gain: '+50k' }]])
  const table = edit(own(newGame(2), 'a', [6, 8, 9]), (d) => void (d.properties[6].level = 1))
  const marked = ({ highlight }: Pieces) => [...highlight['marks'].keys()]
  const paintOf = (pieces: Pieces, tile: number) => {
    const paints: string[] = []
    pieces['tiles'].get(tile)!.group.traverse((part) => part instanceof Mesh && paints.push(part.material.uuid))
    return paints.join()
  }
  const glow = (pieces: Pieces, ms: number) => {
    for (let at = 0; at < ms; at += 50) {
      vi.advanceTimersByTime(50)
      pieces.highlight.animate(performance.now())
    }
  }

  it('stand out within half a second, and nothing is left of that afterwards', () => {
    const pieces = open(table)
    const [house, land] = [6, 9].map((tile) => paintOf(pieces, tile))
    pieces.pick(PICKS)
    // The same prices again are still the same tags, or a click on one could get lost.
    const tags = pieces.callouts.list()
    pieces.pick(new Map(PICKS))
    expect(pieces.callouts.list()).toEqual(tags)
    glow(pieces, 500)
    expect([marked(pieces), pieces.highlight.shade, lightIn(1) < 0.5]).toEqual([[6, 8], 1, true])
    expect(said(pieces)).toEqual([{ kind: 'DEAL', tile: 6, isSale: true, gain: '+110k' }, { kind: 'DEAL', tile: 8, isSale: false, gain: '+50k' }])
    expect([paintOf(pieces, 6) === house, paintOf(pieces, 9) === land]).toEqual([false, true])
    expect([6, 9, null].map((tile) => pieces.highlight.hover(tile))).toEqual([true, false, false])
    pieces.highlight.hover(8)
    glow(pieces, 50)
    expect(pieces.callouts.list().map(({ isRaised }) => isRaised)).toEqual([false, true])
    // Whatever has been sold in the meantime is no longer one of them.
    pieces.pick(new Map([...PICKS].slice(1)))
    expect([marked(pieces), paintOf(pieces, 6) === house]).toEqual([[8], true])
    pieces.pick(null)
    glow(pieces, 500)
    expect([marked(pieces), said(pieces), pieces.highlight.shade, pieces.highlight['lit'].size]).toEqual([[], [], 0, 0])
    expect([6, 9].map((tile) => paintOf(pieces, tile))).toEqual([house, land])
  })

  it('send off what gets sold or pawned, once', () => {
    let s = edit(table, (d) => void Object.assign(d, { phase: 'END_TURN', canRoll: false }))
    const pieces = open(s)
    const leaving = () => pieces.highlight['farewells'].length
    for (const [type, tile] of [['SELL_HOUSE', 6], ['MORTGAGE', 8]] as const) {
      s = act(s, { type, tile, playerId: 'a' })
      pieces.sync(s)
      pieces.sync(edit(s, (d) => void (d.players[1].cash += 1)))
      expect([leaving(), said(pieces)], type).toEqual([1, [{ kind: 'GAIN', text: expect.stringMatching(/^\+\d+k$/) }]])
      glow(pieces, 1300)
      expect([leaving(), said(pieces)], type).toEqual([0, []])
    }
    expect(open(s).highlight['farewells']).toEqual([])
  })
})

describe('a throw of the dice', () => {
  const thrown = (pips: [number, number], dice: DiceSet) => {
    const start = setPlayer(newGame(2), 'a', { dice })
    const pieces = open(start)
    const values = [...pips]
    pieces.sync(act(start, { type: 'ROLL_DICE', playerId: 'a' }, () => (values.shift()! - 0.5) / 6))
    return pieces
  }
  /** What can be seen of it besides the dice. */
  const seen = ({ cup }: Pieces) => ({
    sum: cup['label'] !== null,
    rings: cup['rings'].filter(({ mesh }) => mesh.visible).length,
    bits: cup['dust'].geometry.drawRange.count,
    swirl: cup['swirl'].mesh.visible,
    glow: cup['glow'].visible,
    rays: cup['rays'].visible,
    shines: cup['shine']['uniforms'].shineColor.value.getHex() > 0,
  })
  const NOTHING = { sum: false, rings: 0, bits: 0, swirl: false, glow: false, rays: false, shines: false }

  it('shows the sum once both dice lie still, for a little more than a second', () => {
    const pieces = thrown([3, 4], 'CREAM')
    expect([wait(pieces, DICE_MS - 1), seen(pieces).sum]).toEqual([true, false])
    expect([wait(pieces, 1), seen(pieces).sum, shown(pieces)]).toEqual([true, true, [3, 4]])
    expect([wait(pieces, 1000), seen(pieces).sum]).toEqual([true, true])
    for (const ms of [2000, 100]) wait(pieces, ms)
    expect([wait(pieces, 100), seen(pieces)]).toEqual([false, NOTHING])
    // Whoever opens the page now has missed it.
    expect(seen(open(roll(newGame(2), 3, 4)))).toEqual(NOTHING)
  })

  it.each(DICE_SETS)('leaves traces of its own with %s dice, and waves around a double', (set) => {
    const [isPlain, isRoyal] = [set === 'CREAM', set === 'DRAGON']
    const [plain, double] = [thrown([6, 4], set), thrown([5, 5], set)]
    wait(plain, DICE_MS * DICE_BOUNCES[0] + 1)
    // A ring on the ground with any of them, strokes and grains with all but the plain ones, and a glow with the royal one.
    expect(seen(plain)).toMatchObject({ rings: expect.toSatisfy((count: number) => count > 0), glow: isRoyal, shines: false })
    expect([seen(plain).swirl, seen(plain).bits > 0]).toEqual([!isPlain, !isPlain])
    wait(plain, DICE_MS * (1 - DICE_BOUNCES[0]) + 200)
    wait(double, 0)
    // The light passes over any set. Only a double of the royal one has rays.
    expect(seen(plain)).toMatchObject({ swirl: false, glow: isRoyal, rays: false, shines: true })
    expect(seen(double)).toMatchObject({ glow: isRoyal, rays: isRoyal, shines: true })
    expect([said(plain), said(double)].map((all) => all.find(({ kind }) => kind === 'SUM'))).toEqual([
      { kind: 'SUM', sum: 10, isDouble: false, set },
      { kind: 'SUM', sum: 10, isDouble: true, set },
    ])
    wait(plain, 500)
    wait(double, 0)
    // Waves around a double, and under the royal dice the top of a drum as well.
    const drum = isRoyal ? 1 : 0
    expect([seen(plain).rings, seen(double).rings]).toEqual([drum, 2 + drum])
    for (const pieces of [plain, double]) wait(pieces, 1400)
    expect([seen(plain), seen(double)]).toEqual([NOTHING, NOTHING])
  })

  it.each(DICE_SETS)('gives off something for as long as %s dice turn on their plate, unless they are plain', (set) => {
    for (const calm of [false, true]) {
      isCalm = calm
      const { cup } = open(newGame(2))
      cup['ground'].isLit = true
      cup.play([1, 6], set, performance.now(), Math.random)
      const isSeen = set !== 'CREAM' && !calm
      for (const ms of [6000, 60000]) {
        cup.animate(performance.now() + DICE_MS + ms)
        expect([cup['swirl'].mesh.visible, cup['dust'].visible]).toEqual([isSeen, isSeen])
      }
    }
  })

  it('draws its strokes from the corners of the dice, wherever these are', () => {
    const pieces = thrown([3, 4], 'CERAMIC')
    wait(pieces, 300)
    const { position } = pieces.cup['swirl'].mesh.geometry.attributes
    const strokes = [0, 1, 2, 3].map((i) => new Vector3().fromBufferAttribute(position, (i * position.count) / 4))
    for (const [i, head] of strokes.entries()) expect(head.distanceTo(diceOf(pieces)[i >> 1].mesh.position)).toBeCloseTo(0.49, 2)
  })

  it('never hides a price under the drum of the royal dice', () => {
    const { cup } = thrown([5, 5], 'DRAGON')
    const { x, z } = cup['middle']
    // From its middle to the rail around the sea, which lies diagonally in front of whoever throws.
    const room = SEA_HALF - (Math.abs(x) + Math.abs(z)) / Math.SQRT2
    expect(cup['ground'].mat / 2).toBeLessThan(room)
  })

  it('keeps a shadow on the ground right below each die, from the hand to the end', () => {
    const pieces = thrown([3, 4], 'WOOD')
    for (let at = 0; at <= DICE_MS + 200; at += 100) {
      wait(pieces, at ? 100 : 0)
      for (const { mesh, shadow } of diceOf(pieces)) {
        expect([shadow.position.x, shadow.position.z]).toEqual([mesh.position.x, mesh.position.z])
        expect((shadow.material as MeshBasicMaterial).opacity).toBeGreaterThan(0.1)
      }
    }
  })

  it('shakes the table for a moment when the first die comes down, and when a double lies still', () => {
    const { cup } = thrown([3, 4], 'WOOD')
    const hitAt = performance.now() + DICE_MS * DICE_BOUNCES[0] - 90
    expect([-1, 30, 300].map((ms) => cup.joltAt(hitAt + ms) !== 0)).toEqual([false, true, false])
    const shakesAtRest = (pips: [number, number]) => [10, 130].map((ms) => thrown(pips, 'WOOD').cup.joltAt(performance.now() + DICE_MS + ms) !== 0)
    expect([shakesAtRest([6, 4]), shakesAtRest([5, 5])]).toEqual([[false, false], [true, false]])
  })

  it('is only that for those who prefer less motion', () => {
    isCalm = true
    const pieces = thrown([4, 4], 'DRAGON')
    for (let at = 0; at < DICE_MS; at += 50) {
      wait(pieces, 50)
      expect(seen(pieces)).toEqual({ ...NOTHING, sum: at + 50 >= DICE_MS })
    }
  })
})

describe('buildings', () => {
  /** Heights of what lies on a tile. */
  const heights = (pieces: Pieces, tile: number) => pieces['tiles'].get(tile)!.group.children.map(({ position }) => position.y)
  const isFalling = (pieces: Pieces, tile: number) => Math.max(0, ...heights(pieces, tile)) > 1

  it('fall onto the card when they are bought or built, and at no other time', () => {
    const land = own(newGame(2), 'a', [6])
    const house = edit(land, (d) => void (d.properties[6].level = 1))
    const pieces = open(newGame(2))
    const steps: [what: string, state: GameState, falls: boolean][] = [
      ['land is bought', land, true],
      ['a house is built', house, true],
      ['a festival is held', edit(house, (d) => void (d.properties[6].festivalUntil = 99)), false],
      ['somebody else gets it', own(house, 'b', [6], { level: 1 }), true],
      ['the house is sold', own(house, 'b', [6], { level: 0 }), false],
      ['the bank gets it back', newGame(2), false],
      ['somebody buys it with a villa on it', own(land, 'a', [6], { level: 2 }), true],
    ]
    for (const [what, state, falls] of steps) {
      pieces.sync(state)
      expect([wait(pieces, 200), isFalling(pieces, 6)], what).toEqual([falls, falls])
      expect([wait(pieces, 1000), heights(pieces, 6).every((y) => y === 0 || y === RAIL_Y)], what).toEqual([false, true])
    }
    // Somebody who opens the page later finds everything standing.
    expect([wait(open(house), 0), isFalling(open(house), 6)]).toEqual([false, false])
  })

  it.each([[0, false], [1, false], [2, false], [3, false], [1, true], [2, true], [3, true]] as const)('never hide a name or a price from the default view at level %i, from files: %s', (level, areThere) => {
    drops.areThere = areThere
    // Everything that can stand on a tile at once, and no color complete: its border runs around the whole tile.
    const patch = { level, festivalUntil: 99, blackoutUntil: 99 }
    const all = own(newGame(2), 'a', [...OWNABLE_TILES], patch)
    const pieces = open(own(all, 'b', OWNABLE_TILES.filter((_, i) => i % 2), patch))
    pieces.root.updateMatrixWorld()
    const { phi, theta } = VIEWS.diamond
    // As far away as the camera is on a wide screen, and on a phone.
    for (const distance of [29, 83]) {
      const eye = new Vector3().setFromSphericalCoords(distance, phi, theta - BOARD_YAW)
      for (const tile of OWNABLE_TILES) {
        let nearest = Infinity
        const point = new Vector3()
        pieces['tiles'].get(tile)!.group.traverse((part) => {
          if (!(part instanceof Mesh)) return
          const { position } = part.geometry.attributes
          for (let i = 0; i < position.count; i++) {
            point.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld)
            // What it covers on the ground.
            const { x, z } = point.sub(eye).multiplyScalar(eye.y / -point.y).add(eye)
            nearest = Math.min(nearest, [z, -x, -z, x][Math.floor(tile / 10)] - SEA_HALF)
          }
        })
        expect(nearest, `tile ${tile} from ${distance}`).toBeGreaterThan(BANDS.name[1])
      }
    }
  })

  it('are told apart by level and by owner', () => {
    const pieces = open(newGame(2))
    const looks = ['a', 'b'].flatMap((id) =>
      ([0, 1, 2, 3] as const).map((level) => {
        pieces.sync(own(newGame(2), id, [37, 39], { level }))
        return [37, 39].map((tile) => shapesOf(pieces['tiles'].get(tile)!.group).join())
      }),
    )
    expect(new Set(looks.map(([hoanKiem]) => hoanKiem)).size).toBe(8)
    // The tower instead of a hotel.
    expect(looks.map(([hoanKiem, landmark]) => hoanKiem === landmark)).toEqual([true, true, true, false, true, true, true, false])
  })

  it('get a brass border once their owner has the whole color, closed around tiles that touch', () => {
    const [ownsTwo, ownsAll] = [own(newGame(2), 'a', [11, 13]), own(newGame(2), 'a', [11, 13, 14])]
    const pieces = open(ownsTwo)
    const trimOf = (tile: number) => {
      const shapes = shapesOf(pieces['tiles'].get(tile)!.group)
      return pieces['models'].trims.findIndex((trim) => shapes.includes(shapesOf(trim)[0]))
    }
    expect([11, 13, 14].map(trimOf)).toEqual([-1, -1, -1])
    pieces.sync(ownsAll)
    // Reading them from the board's left side, 14 is to the right of 13.
    expect([11, 13, 14].map(trimOf)).toEqual([0, 2, 1])
    expect([wait(pieces, 200), isFalling(pieces, 11), wait(pieces, 1000)]).toEqual([true, true, false])
  })
})

describe('the clock of the match', () => {
  it('stands before Đỗ Xe Miễn Phí without hiding a tile from the default view', () => {
    const { root } = buildClock(paints)
    root.position.set(CLOCK.x, SEA_Y, CLOCK.z)
    root.updateMatrixWorld()
    const { phi, theta } = VIEWS.diamond
    const toBoard = (point: Vector3) => point.applyAxisAngle(new Vector3(0, 1, 0), -BOARD_YAW)
    const inner = onTile(spotOf(20), 0, TILE_DEPTH * Math.SQRT1_2)
    const base = toBoard(new Vector3(CLOCK.x, 0, CLOCK.z))
    expect(Math.hypot(base.x - inner.x, base.z - inner.z)).toBeLessThan(2.7)
    for (const distance of [29, 83]) {
      const eye = new Vector3().setFromSphericalCoords(distance, phi, theta)
      root.traverse((part) => {
        if (!(part instanceof Mesh)) return
        const { position } = part.geometry.attributes
        for (let i = 0; i < position.count; i++) {
          const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld)
          const covered = toBoard(point.sub(eye).multiplyScalar(eye.y / -point.y).add(eye))
          expect(tileAt(covered), `from ${distance}`).toBeNull()
        }
      })
    }
  })
})
