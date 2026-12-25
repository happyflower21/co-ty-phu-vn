import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getActionError } from '../../engine/reducer'
import type { AdminAction, GameAction, GameState, HouseRules, Token } from '../../engine/types'
import { draw, landOn, NO_RULES, own, player, seededRng, setPlayer, skipTurn, SURVIVAL } from '../../engine/__tests__/helpers'
import {
  AUCTION_MS,
  GRACE_MS,
  HostRoom,
  newRoom,
  OFFER_MS,
  SNAPSHOT_VERSION,
  WALK_MS,
  type RoomSnapshot,
} from '../hostRoom'
import { DEAL_MS, INTRO_MS, paceOf, SPOTLIGHT_MS } from '../pace'
import type { HostMessage, Link, Move, StateSync } from '../protocol'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => vi.restoreAllMocks())

const LANDMARK = 39
const HOAN_KIEM = 37
const secretOf = (name: string) => name.padEnd(32, '.')

/** A player's end of a connection. */
class Phone implements Link<HostMessage> {
  readonly inbox: HostMessage[] = []
  private lastId = 0
  send(message: HostMessage): void {
    this.inbox.push(structuredClone(message))
  }
  close(lastWord: HostMessage): void {
    this.send(lastWord)
  }
  get sync(): StateSync {
    return this.inbox.findLast((m) => m.type === 'STATE_SYNC')!
  }
  get goodbye(): string | undefined {
    return this.inbox.find((m) => m.type === 'BYE')?.reason
  }
  /** Extra fields stand for whatever a tampered client may add. */
  play(room: HostRoom, move: Move & { playerId?: string }, id = ++this.lastId): string | null {
    room.receive(this, { type: 'PLAYER_ACTION', id, move })
    return this.sync.answer!.error
  }
}

function open(snapshot: RoomSnapshot = newRoom({ name: 'An', token: 'PHO', dice: 'CREAM' })) {
  const host = new Phone()
  const saved: RoomSnapshot[] = []
  const room = new HostRoom(snapshot, host, (s) => void saved.push(structuredClone(s)))
  return { room, host, saved, latest: () => saved.at(-1)! }
}

function join(room: HostRoom, name: string, token: Token = 'CUB', playerId: string | null = null): Phone {
  const phone = new Phone()
  room.receive(phone, { type: 'JOIN_REQUEST', name, token, playerId, secret: secretOf(name) })
  return phone
}

/** Host An, guests Bình and Chi, put into a hand-made situation through the host's own reload path. */
function table(change: (s: GameState, ids: { a: string; b: string; c: string }) => GameState = (s) => s) {
  const lobby = open()
  const [b, c] = [join(lobby.room, 'Bình'), join(lobby.room, 'Chi', 'PHIN')]
  lobby.host.play(lobby.room, { type: 'START_GAME' })
  lobby.room.stop()
  const ids = { a: lobby.host.sync.you, b: b.sync.you, c: c.sync.you }
  const { state, ...rest } = lobby.latest()
  const reopened = open({ ...rest, state: change({ ...state, news: [] }, ids) })
  return {
    ...reopened,
    ids,
    b: join(reopened.room, 'Bình', 'CUB', ids.b),
    c: join(reopened.room, 'Chi', 'PHIN', ids.c),
  }
}

const names = (s: GameState) => s.players.map((p) => p.name)

describe('lobby', () => {
  it('seats guests under ids of its own, with their own name and token', () => {
    const { room, host } = open()
    const b = join(room, 'An', 'PHO', 'i-would-like-this-id')
    const [first, second] = host.sync.state.players
    expect([first.name, first.token, second.name, second.token]).toEqual(['An', 'PHO', 'An 2', 'ROBOT'])
    expect(b.sync.you).toBe(second.id)
    expect(second.id).toMatch(/^[0-9a-f]{32}$/)
    expect(b.sync.state).toEqual(host.sync.state)
    expect(host.sync.presence).toEqual({ [first.id]: 'ONLINE', [second.id]: 'ONLINE' })
  })

  it('cleans up names that would spoil the screens of others', () => {
    const { room, host } = open()
    join(room, ' \u202E Trùm\u0000  Đất\nxxxxxxxxxx')
    expect(names(host.sync.state)).toEqual(['An', 'Trùm Đất xxxxxxx'])
  })

  it('has room for four, bots included', () => {
    const { room, host } = open()
    room.addBot('TRADER')
    room.addBot('TRADER')
    join(room, 'Bình')
    expect(names(host.sync.state)).toEqual(['An', 'Cò Đất', 'Cò Đất 2', 'Bình'])
    expect(new Set(host.sync.state.players.map((p) => p.token)).size).toBe(4)
    const late = join(room, 'Chi')
    room.addBot('CAUTIOUS')
    expect(late.goodbye).toBe('Phòng đã đủ 4 người.')
    expect(host.sync.state.players).toHaveLength(4)
  })

  it('lets everyone change their own name, token and dice, but not take a token in use', () => {
    const { room, host } = open()
    const b = join(room, 'Bình', 'CUB')
    const wish = { type: 'JOIN_REQUEST', name: 'Bi', token: 'DRAGON', playerId: null, secret: secretOf('Bình') }
    room.receive(b, { ...wish, dice: 'WOOD' })
    expect(host.sync.state.players[1]).toMatchObject({ id: b.sync.you, name: 'Bi', token: 'DRAGON', dice: 'WOOD' })
    room.receive(b, { ...wish, dice: '<img>' })
    expect(host.sync.state.players[1].dice).toBe('CREAM')
    room.receive(b, { type: 'JOIN_REQUEST', name: 'Bi', token: 'PHO', playerId: null, secret: secretOf('Bình') })
    expect(host.sync.state.players[1]).toMatchObject({ name: 'Bi', token: 'DRAGON' })
    expect(host.sync.state.players).toHaveLength(2)
  })

  it('removes bots and absent people, never someone who is connected', () => {
    const { room, host } = open()
    const b = join(room, 'Bình')
    room.addBot('AGGRESSIVE')
    const [a, , bot] = host.sync.state.players
    for (const id of [a.id, b.sync.you, 'nobody']) room.removeSeat(id)
    expect(names(host.sync.state)).toEqual(['An', 'Bình', 'Hổ Báo'])
    room.removeSeat(bot.id)
    room.drop(b)
    room.removeSeat(b.sync.you)
    expect(names(host.sync.state)).toEqual(['An'])
    // Bình's time to come back runs out during a game that Bình is no longer part of.
    room.addBot('TRADER')
    host.play(room, { type: 'START_GAME' })
    vi.advanceTimersByTime(GRACE_MS)
    expect(host.sync.presence).toEqual({ [a.id]: 'ONLINE' })
  })

  it('keeps the seat of a guest who reloads, and frees it when they stay away', () => {
    const { room, host } = open()
    const b = join(room, 'Bình')
    room.drop(b)
    expect(host.sync.presence[b.sync.you]).toBe('OFFLINE')
    vi.advanceTimersByTime(GRACE_MS - 1)
    const back = join(room, 'Bình', 'CUB', b.sync.you)
    expect(back.sync.you).toBe(b.sync.you)
    vi.advanceTimersByTime(GRACE_MS * 2)
    expect(names(host.sync.state)).toEqual(['An', 'Bình'])
    room.drop(back)
    vi.advanceTimersByTime(GRACE_MS)
    expect(names(host.sync.state)).toEqual(['An'])
  })

  it('takes the house rules into the game and freezes the lobby once it starts', () => {
    const { room, host } = open()
    const b = join(room, 'Bình')
    const rules: HouseRules = { ...NO_RULES, speedMode: true, freeParkingJackpot: true, startingCash: 5000 }
    room.setRules(rules)
    expect(b.play(room, { type: 'START_GAME' })).toBe('Chỉ chủ phòng mới làm được việc này.')
    expect(host.play(room, { type: 'START_GAME' })).toBeNull()
    const { state } = host.sync
    expect([state.phase, state.rules]).toEqual(['ROLL', rules])
    expect(Object.values(state.properties).filter((p) => p.ownerId)).toHaveLength(4)

    room.setRules({ ...rules, speedMode: false })
    room.addBot('TRADER')
    room.receive(b, { type: 'JOIN_REQUEST', name: 'Bi', token: 'DRAGON', playerId: null, secret: secretOf('Bình') })
    expect(join(room, 'Chi').goodbye).toMatch(/đã bắt đầu/)
    expect(host.sync.state).toEqual(state)
  })
})

describe('who is who', () => {
  it('goes by the connection, whatever player id a message claims', () => {
    const { room, host, b, ids } = table()
    const before = host.sync.state
    expect(b.play(room, { type: 'ROLL_DICE', playerId: ids.a })).toBe('Chưa tới lượt bạn.')
    expect(host.sync.state).toEqual(before)
    expect(host.play(room, { type: 'ROLL_DICE', playerId: ids.b })).toBeNull()
    expect(host.sync.action).toEqual({ type: 'ROLL_DICE', playerId: ids.a })
  })

  it('keeps the clock of the auction out of the hands of guests', () => {
    const { room, host, b, ids } = table((s) => landOn(s, LANDMARK))
    host.play(room, { type: 'DECLINE_BUY' })
    const move = { type: 'RESOLVE_AUCTION', bidCount: 0, playerId: ids.a } as const
    expect(b.play(room, move)).toBe('Chỉ chủ phòng mới làm được việc này.')
    expect(host.sync.state.phase).toBe('AUCTION')
  })

  it('ignores connections that never took a seat', () => {
    const { room, host } = table()
    const stranger = new Phone()
    const heard = host.inbox.length
    room.receive(stranger, { type: 'PLAYER_ACTION', id: 1, move: { type: 'ROLL_DICE' } })
    room.receive(stranger, { type: 'CHAT_MSG', text: 'Alo' })
    room.receive(stranger, { type: 'BYE' })
    room.drop(stranger)
    expect([stranger.inbox.length, host.inbox.length]).toEqual([0, heard])
  })

  it('gives a seat back only to whoever knows its secret', () => {
    const { room, host, b, ids } = table()
    for (const name of ['Kẻ gian', 'Chi']) {
      expect(join(room, name, 'CUB', ids.b).goodbye).toMatch(/đã bắt đầu/)
    }
    expect(join(room, 'Kẻ gian', 'CUB', ids.a).goodbye).toMatch(/đã bắt đầu/)
    expect(b.goodbye).toBeUndefined()

    const newTab = join(room, 'Bình', 'CUB', ids.b)
    expect(newTab.sync.you).toBe(ids.b)
    expect(b.goodbye).toMatch(/tab khác/)
    room.drop(b) // the old connection closing must not count as the player leaving
    expect(host.sync.presence[ids.b]).toBe('ONLINE')
    const [heard, before] = [b.inbox.length, host.sync]
    room.receive(b, { type: 'PLAYER_ACTION', id: 99, move: { type: 'PASS_BID' } })
    room.receive(b, { type: 'CHAT_MSG', text: 'Alo' })
    expect([b.inbox.length, host.sync]).toEqual([heard, before])
  })

  it('never lets a secret out', () => {
    const { room, host, b, c, latest } = table()
    b.play(room, { type: 'ROLL_DICE' })
    room.drop(c)
    const secrets = Object.values(latest().secrets)
    expect(secrets).toHaveLength(3)
    const everythingSent = JSON.stringify([host.inbox, b.inbox, c.inbox])
    for (const secret of secrets) expect(everythingSent).not.toContain(secret)
  })

  it('survives malformed messages', () => {
    const { room, host, b } = table()
    const [stranger, heard] = [new Phone(), [host.inbox.length, b.inbox.length]]
    const id = 50
    const junk: unknown[] = [
      null, undefined, 7, 'ROLL_DICE', [], {},
      { type: 'STATE_SYNC', state: {} },
      { type: 'PLAYER_ACTION' },
      { type: 'PLAYER_ACTION', id: '1', move: { type: 'ROLL_DICE' } },
      { type: 'PLAYER_ACTION', id: 1.5, move: { type: 'ROLL_DICE' } },
      { type: 'PLAYER_ACTION', id, move: 'ROLL_DICE' },
      { type: 'PLAYER_ACTION', id, move: { type: 'ROLL_DICE', padding: 'x'.repeat(2000) } },
      { type: 'CHAT_MSG', text: '   ' },
      { type: 'CHAT_MSG', text: { toString: 'Alo' } },
      { type: 'EMOTE', emote: '<b>' },
      { type: 'JOIN_REQUEST', name: 'Bình', token: 'CUB' },
      { type: 'JOIN_REQUEST', name: 'Bình', token: 'CUB', secret: 'too short' },
    ]
    for (const message of junk) for (const phone of [host, b, stranger]) room.receive(phone, message)
    expect([host.inbox.length, b.inbox.length]).toEqual(heard)
    expect(stranger.inbox).toEqual([])
    expect(b.play(room, { type: '__proto__' } as never, id)).toBe('Thao tác không hợp lệ.')
  })
})

describe('moves', () => {
  it('plays a move that arrives twice only once, and repeats the answer', () => {
    const { room, host, ids } = table((s, { a }) => own(s, a, [HOAN_KIEM, LANDMARK]))
    const build: Move = { type: 'BUILD_HOUSE', tile: LANDMARK }
    expect([host.play(room, build, 7), host.play(room, build, 7), host.play(room, build, 6)]).toEqual([null, null, null])
    expect(host.sync.state.properties[LANDMARK].level).toBe(1)
    expect(host.sync.answer).toEqual({ id: 7, error: null })
    expect(host.play(room, { ...build, tile: 5 }, 8)).toBe('Ô này không phải của bạn.')
    expect(host.sync.you).toBe(ids.a)
  })

  it('tells only the sender why a move was refused', () => {
    const { room, host, b, c } = table()
    const [heardByHost, heardByC, rev] = [host.inbox.length, c.inbox.length, host.sync.rev]
    expect(b.play(room, { type: 'ROLL_DICE' })).toBe('Chưa tới lượt bạn.')
    expect([host.inbox.length, c.inbox.length, b.sync.rev]).toEqual([heardByHost, heardByC, rev])
  })

  it('passes chat and emotes on to everyone, signed by the host', () => {
    const { room, host, b, c, ids } = table()
    room.receive(b, { type: 'CHAT_MSG', text: '  Trả  tiền\nđi! ', playerId: ids.a })
    room.receive(b, { type: 'EMOTE', emote: '🤑', playerId: ids.a })
    for (const phone of [host, b, c]) {
      expect(phone.inbox.slice(-2)).toEqual([
        { type: 'CHAT_MSG', playerId: ids.b, text: 'Trả tiền đi!' },
        { type: 'EMOTE', playerId: ids.b, emote: '🤑' },
      ])
    }
  })
})

describe('auction clock', () => {
  const auction = () => {
    const t = table((s) => landOn(s, LANDMARK))
    t.host.play(t.room, { type: 'DECLINE_BUY' })
    return t
  }

  it('gives every new bid the full ten seconds, then hands over the deed', () => {
    const { room, host, b, c, ids } = auction()
    expect(host.sync.auctionMsLeft).toBe(AUCTION_MS)
    vi.advanceTimersByTime(AUCTION_MS - 1)
    expect(b.play(room, { type: 'PLACE_BID', amount: 100 })).toBeNull()
    expect(host.sync.auctionMsLeft).toBe(AUCTION_MS)
    vi.advanceTimersByTime(AUCTION_MS - 1)
    expect(host.sync.state.phase).toBe('AUCTION')
    expect(c.play(room, { type: 'PLACE_BID', amount: 200 })).toBeNull()
    vi.advanceTimersByTime(AUCTION_MS)
    const { state, auctionMsLeft } = host.sync
    expect([state.phase, state.properties[LANDMARK].ownerId, auctionMsLeft]).toEqual(['END_TURN', ids.c, null])
    expect(player(state, ids.c).cash).toBe(1800)
  })

  it('is not extended by someone passing or dropping out', () => {
    const { room, host, b, c } = auction()
    vi.advanceTimersByTime(6000)
    b.play(room, { type: 'PASS_BID' })
    room.drop(c)
    expect(host.sync.auctionMsLeft).toBe(4000)
    vi.advanceTimersByTime(4000)
    expect(host.sync.state).toMatchObject({ phase: 'END_TURN', auction: null })
    expect(host.sync.state.properties[LANDMARK].ownerId).toBeNull()
  })

  it('starts afresh for an auction that follows right after another', () => {
    const { room, host, b, c } = auction()
    vi.advanceTimersByTime(9000)
    for (const phone of [host, b, c]) phone.play(room, { type: 'PASS_BID' })
    host.play(room, { type: 'END_TURN' })
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.2) // a 1 and a 2
    b.play(room, { type: 'ROLL_DICE' })
    b.play(room, { type: 'FINISH_MOVE' })
    b.play(room, { type: 'DECLINE_BUY' })
    expect(host.sync.state.auction).toMatchObject({ tile: 3, bidCount: 0 })
    vi.advanceTimersByTime(AUCTION_MS - 1)
    expect(host.sync.state.phase).toBe('AUCTION')
    vi.advanceTimersByTime(1)
    expect(host.sync.state.phase).toBe('END_TURN')
  })
})

describe('clock of a turn', () => {
  /** What the host does for "a", who is connected but presses nothing, and when. */
  const played = (change: Parameters<typeof table>[0]) => {
    const t = table(change)
    const { rev, turnRemainingSec } = t.host.sync
    vi.advanceTimersByTime(turnRemainingSec! * 1000 - 1)
    expect(t.host.sync.rev).toBe(rev)
    vi.advanceTimersByTime(1)
    expect(t.host.sync.action!.playerId).toBe(t.ids.a)
    return { ...t, sec: turnRemainingSec, action: t.host.sync.action! }
  }

  it('gives 15 seconds to roll and 20 for everything else, then does the least', () => {
    const { room, host, sec, action } = played((s) => s)
    expect([sec, action.type]).toEqual([15, 'ROLL_DICE'])
    expect(host.sync.turnRemainingSec).toBeNull() // nobody decides anything during a walk
    room.stop()

    expect(played((s) => landOn(s, LANDMARK))).toMatchObject({ sec: 20, action: { type: 'DECLINE_BUY' } })
    expect(played((s, { a }) => landOn(own(s, a, [LANDMARK]), LANDMARK))).toMatchObject({ sec: 20, action: { type: 'SKIP_UPGRADE' } })
    expect(played((s, { b }) => landOn(own(s, b, [LANDMARK]), LANDMARK))).toMatchObject({ sec: 20, action: { type: 'DECLINE_BUYOUT' } })
    expect(played((s) => landOn(s, 20))).toMatchObject({ sec: 20, action: { type: 'END_TURN' } })
  })

  it('does not spend anybody\'s money the way a bot would', () => {
    const jailed = played((s, { a }) => setPlayer(s, a, { position: 10, inJail: true, jailCards: ['CHANCE-9'] }))
    expect(jailed.action.type).toBe('ROLL_DICE')
    const builder = played((s, { a }) => landOn(own(s, a, [HOAN_KIEM, LANDMARK]), 20))
    expect(builder.action.type).toBe('END_TURN')
  })

  it('picks a tile for a drawn card, and pays a debt step by step', () => {
    const festival = played((s, { a }) => draw(own(s, a, [LANDMARK]), 'CHANCE', (e) => e.kind === 'FESTIVAL'))
    expect(festival.action).toMatchObject({ type: 'APPLY_FESTIVAL', tile: LANDMARK })

    const { host, sec, action } = played((s, { a, b }) =>
      landOn(own(own(setPlayer(s, a, { cash: 0 }), a, [5, 15]), b, [HOAN_KIEM]), HOAN_KIEM),
    )
    expect([sec, action.type, host.sync.state.phase]).toEqual([20, 'MORTGAGE', 'DEBT_RESOLUTION'])
    expect(host.sync.turnRemainingSec).toBe(20)
    vi.advanceTimersByTime(20_000)
    expect([host.sync.action!.type, host.sync.state.phase]).toEqual(['MORTGAGE', 'END_TURN'])
  })

  it('starts over with every move, not when somebody drops out', () => {
    const { room, host, c, ids } = table((s, { a }) => ({ ...own(s, a, [5]), phase: 'END_TURN', canRoll: false }))
    vi.advanceTimersByTime(12_000)
    room.drop(c)
    expect(host.sync.turnRemainingSec).toBe(8)
    host.play(room, { type: 'MORTGAGE', tile: 5 })
    expect(host.sync.turnRemainingSec).toBe(20)
    expect(host.sync.action!.playerId).toBe(ids.a)
  })

  it('waits until everybody has seen what happened', () => {
    const { room, host } = table((s) => ({ ...s, decks: { ...s.decks, CHANCE: ['CHANCE-12'] } })) // a bonus
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.4).mockReturnValueOnce(0.5) // a 3 and a 4
    host.play(room, { type: 'ROLL_DICE' })
    host.play(room, { type: 'FINISH_MOVE' })
    expect(host.sync.state.news).toMatchObject([{ kind: 'CARD' }])
    expect(host.sync.turnRemainingSec).toBe(20 + SPOTLIGHT_MS / 1000)
  })

  it('never lets people who press nothing hold up the table', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRng(3))
    const { host, b } = table()
    const clocks = new Set<string>()
    for (let i = 0; i < 1000 && host.sync.state.phase !== 'GAME_OVER'; i++) {
      const { rev, state } = host.sync
      vi.advanceTimersByTime(30_000)
      clocks.add(state.phase)
      expect(host.sync.rev, `stuck in ${state.phase}`).toBeGreaterThan(rev)
    }
    expect(host.sync.state.endReason).toBe('TIME_UP')
    expect(b.sync.state).toEqual(host.sync.state)
    expect(clocks.size).toBeGreaterThan(2)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('clock of the game', () => {
  const started = (rules: Partial<HouseRules> = {}) => {
    const lobby = open()
    const b = join(lobby.room, 'Bình')
    lobby.room.setRules({ ...NO_RULES, ...rules })
    expect(lobby.host.sync.matchElapsedSec).toBeNull()
    lobby.host.play(lobby.room, { type: 'START_GAME' })
    return { ...lobby, b }
  }

  it.each([900, 1200, 1800] as const)('runs for the %i seconds set for the room, once the curtain is up', (duration) => {
    vi.spyOn(Math, 'random').mockImplementation(seededRng(3))
    const { host } = started({ matchDurationSec: duration })
    expect(host.sync.matchElapsedSec).toBe(-INTRO_MS / 1000)
    vi.advanceTimersByTime(INTRO_MS + duration * 1000 - 1)
    expect(host.sync.state.phase).not.toBe('GAME_OVER')
    vi.advanceTimersByTime(1 + WALK_MS)
    expect(host.sync.state).toMatchObject({ phase: 'GAME_OVER', endReason: 'TIME_UP' })
    expect(host.sync.matchElapsedSec).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('only tells how long the game has been going on in survival mode', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRng(3))
    const { host, room, latest } = started(SURVIVAL)
    vi.advanceTimersByTime(INTRO_MS + 3_600_000)
    room.stop()
    expect(host.sync.state.phase).not.toBe('GAME_OVER')
    const again = open(latest())
    expect(again.host.sync.matchElapsedSec).toBeGreaterThan(3600 - 30)
    expect(again.host.sync.matchElapsedSec).toBeLessThanOrEqual(3600)
  })

  it('lets a walk end first', () => {
    const { latest, room, host } = started()
    vi.spyOn(Math, 'random').mockReturnValue(0.2) // a double 2, onto the income tax
    host.play(room, { type: 'ROLL_DICE' })
    room.stop()
    const again = open({ ...latest(), matchMs: 899_000 })
    vi.advanceTimersByTime(5000)
    expect(again.host.sync.state.phase).toBe('MOVING')
    again.host.play(again.room, { type: 'FINISH_MOVE' })
    vi.advanceTimersByTime(1)
    expect(again.host.sync.state.endReason).toBe('TIME_UP')
  })

  it('goes on from where it was when the host reloads', () => {
    const { latest, room, host } = started()
    vi.advanceTimersByTime(INTRO_MS + 10_000)
    host.play(room, { type: 'ROLL_DICE' })
    room.stop()
    vi.advanceTimersByTime(60_000)
    expect(open(latest()).host.sync.matchElapsedSec).toBe(10)
  })

  it('stands still with everything else while the only player looks away', () => {
    const { room, host } = open()
    room.addBot('TRADER')
    host.play(room, { type: 'START_GAME' })
    vi.advanceTimersByTime(INTRO_MS + 5000)
    vi.spyOn(Math, 'random').mockReturnValue(0.2) // a double 2, onto the income tax
    host.play(room, { type: 'ROLL_DICE' })
    room.setPaused(true)
    room.finishMove() // means the bots; nothing happens
    host.play(room, { type: 'FINISH_MOVE' }) // the screen goes on for as long as the walk takes
    const { rev, state } = host.sync
    expect(state.phase).not.toBe('MOVING')
    vi.advanceTimersByTime(3_600_000)
    expect([host.sync.rev, vi.getTimerCount()]).toEqual([rev, 0])
    room.setPaused(false)
    room.setPaused(false)
    expect(host.sync.state).toEqual(state)
    expect(host.sync.matchElapsedSec).toBe(5)
    expect(host.sync.turnRemainingSec).toBeGreaterThanOrEqual(15)
    vi.advanceTimersByTime(60_000)
    expect(host.sync.rev).toBeGreaterThan(rev + 1)
  })

  it('goes on with an auction as well, and the bots in it', () => {
    const lobby = open()
    lobby.room.addBot('TRADER')
    lobby.host.play(lobby.room, { type: 'START_GAME' })
    lobby.room.stop()
    const { state, ...rest } = lobby.latest()
    const { room, host } = open({ ...rest, state: landOn(state, LANDMARK) })
    host.play(room, { type: 'DECLINE_BUY' })
    room.setPaused(true)
    vi.advanceTimersByTime(60_000)
    room.setPaused(false)
    expect(host.sync.auctionMsLeft).toBe(AUCTION_MS)
    vi.advanceTimersByTime(1200)
    expect(host.sync.action!.type).toBe('PLACE_BID')
  })
})

describe('dashboard', () => {
  const CASH: AdminAction = { type: 'ADMIN_SET_CASH', playerId: '', amount: 5 }

  it('changes the game for every screen at once', () => {
    const { room, host, b, c, ids } = table()
    const { rev } = host.sync
    expect(room.admin({ ...CASH, playerId: ids.b } as AdminAction)).toBeNull()
    for (const phone of [host, b, c]) {
      expect(phone.sync).toMatchObject({ rev: rev + 1, action: null, isEdited: true })
      expect(player(phone.sync.state, ids.b).cash).toBe(5)
      expect(phone.sync.state.news).toEqual([{ kind: 'ADMIN', action: 'ADMIN_SET_CASH', playerId: ids.b }])
    }
    room.admin({ ...CASH, playerId: ids.b, silent: true } as AdminAction)
    expect(b.sync.state.news).toEqual([])
    const before = host.inbox.length
    expect(room.admin(CASH)).toBe('Không có người chơi này trong ván.')
    expect(host.inbox).toHaveLength(before)
  })

  it('is closed to everything that comes over a connection, from guests and strangers alike', () => {
    const { room, host, b, ids } = table()
    const { rev, state } = host.sync
    const stranger = new Phone()
    const edits = [
      { type: 'ADMIN_SET_CASH', playerId: ids.b, amount: 99_999 },
      { type: 'ADMIN_SET_PROPERTY', tileId: LANDMARK, ownerId: ids.b, level: 3 },
      { type: 'ADMIN_RIG_DICE', dice: [6, 6], lock: true },
      { type: 'ADMIN_GRANT_MONOPOLY', playerId: ids.b, groups: ['RED', 'PINK', 'BROWN'] },
      { type: 'ADMIN_FORCE_BANKRUPT', playerId: ids.a },
      { type: 'ADMIN_LOAD_STATE', state: {} },
      { type: 'ADMIN_WHATEVER_COMES_NEXT' },
      { type: ['ADMIN_FORCE_NEXT_TURN'] },
    ]
    let id = 100
    for (const move of edits) {
      for (const phone of [b, stranger, host]) {
        for (const claim of [{}, { playerId: ids.a }]) {
          room.receive(phone, { type: 'PLAYER_ACTION', id: ++id, move: { ...move, ...claim } })
          room.receive(phone, { ...move, ...claim })
        }
      }
    }
    expect(host.sync).toMatchObject({ rev, state })
    // And the engine would not have known what to do with them either.
    expect(getActionError(state, { ...edits[0], playerId: ids.a } as unknown as GameAction)).toBe('Thao tác không hợp lệ.')
    expect(b.play(room, { type: 'ROLL_DICE' }, ++id)).toBe('Chưa tới lượt bạn.')
  })

  it('stops the clocks of the match and of the turn, and lets them go on from there', () => {
    // Not a throw that ends on a card which sends the figure on: nobody is timed while it walks.
    vi.spyOn(Math, 'random').mockImplementation(seededRng(3))
    const { room, host, b } = table()
    vi.advanceTimersByTime(5000)
    const { matchElapsedSec } = host.sync
    room.pauseTimers(true)
    expect(b.sync).toMatchObject({ isClockStopped: true, turnRemainingSec: null })
    const { rev, matchElapsedSec: at } = host.sync
    expect(at).toBeCloseTo(matchElapsedSec! + 5, 5)
    vi.advanceTimersByTime(3_600_000)
    expect(host.sync.rev).toBe(rev)
    // Whoever is on turn can play, but still nobody is in a hurry.
    host.play(room, { type: 'ROLL_DICE' })
    expect(host.sync).toMatchObject({ state: { phase: 'MOVING' }, matchElapsedSec: at })

    room.pauseTimers(false)
    expect(b.sync).toMatchObject({ isClockStopped: false, matchElapsedSec: at })
    host.play(room, { type: 'FINISH_MOVE' })
    expect(host.sync.turnRemainingSec).toBeGreaterThan(0)
  })

  it('stops an auction as well, and gives it the full time afterwards', () => {
    const { room, host } = table((s) => ({ ...landOn(s, LANDMARK), news: [] }))
    host.play(room, { type: 'DECLINE_BUY' })
    vi.advanceTimersByTime(AUCTION_MS - 1000)
    room.pauseTimers(true)
    expect(host.sync.auctionMsLeft).toBeNull()
    vi.advanceTimersByTime(60_000)
    expect(host.sync.state.phase).toBe('AUCTION')
    room.pauseTimers(false)
    expect(host.sync.auctionMsLeft).toBe(AUCTION_MS)
    vi.advanceTimersByTime(AUCTION_MS)
    expect(host.sync.state.phase).toBe('END_TURN')
  })

  it('keeps clocks that it has stopped where they are while the only player looks away', () => {
    const { room, host } = open()
    room.addBot('TRADER')
    room.pauseTimers(true)
    vi.advanceTimersByTime(20_000)
    host.play(room, { type: 'START_GAME' })
    expect(host.sync.matchElapsedSec).toBe(-INTRO_MS / 1000)
    room.setPaused(true)
    vi.advanceTimersByTime(20_000)
    room.setPaused(false)
    expect(host.sync).toMatchObject({ isClockStopped: true, matchElapsedSec: -INTRO_MS / 1000 })
    room.pauseTimers(false)
    expect(host.sync).toMatchObject({ isClockStopped: false, matchElapsedSec: -INTRO_MS / 1000 })
  })

  it('leaves a mark on the game with whatever it does to the clocks', () => {
    const deeds: ((room: HostRoom) => void)[] = [(room) => room.pauseTimers(true), (room) => room.setTurnLimit(false), (room) => room.setMatchRemainingSec(10)]
    for (const deed of deeds) {
      const { room, b } = table()
      expect(b.sync.state.isTampered).toBeUndefined()
      deed(room)
      expect(b.sync.state.isTampered).toBe(true)
    }
  })

  it('jumps to the last seconds of the match, stopped or not', () => {
    const { room, host } = table()
    room.setTurnLimit(false)
    room.setMatchRemainingSec(115)
    expect(host.sync.matchElapsedSec).toBe(900 - 115)
    room.pauseTimers(true)
    vi.advanceTimersByTime(60_000)
    room.setMatchRemainingSec(10)
    expect(host.sync.matchElapsedSec).toBe(890)
    room.pauseTimers(false)
    vi.advanceTimersByTime(9999)
    expect(host.sync.state.phase).toBe('ROLL')
    vi.advanceTimersByTime(1)
    expect(host.sync.state).toMatchObject({ phase: 'GAME_OVER', endReason: 'TIME_UP' })

    const survival = table((s) => ({ ...s, rules: { ...s.rules, ...SURVIVAL } }))
    const { rev } = survival.host.sync
    survival.room.setMatchRemainingSec(10)
    expect(survival.host.sync.rev).toBe(rev)
  })

  it('takes the limit off the turns, and puts it back', () => {
    const { room, host } = table()
    room.setTurnLimit(false)
    const { rev } = host.sync
    vi.advanceTimersByTime(120_000)
    expect(host.sync).toMatchObject({ rev, turnRemainingSec: null, isClockStopped: false })
    room.setTurnLimit(true)
    expect(host.sync.turnRemainingSec).toBe(15)
  })
})

describe('bots', () => {
  it('take a natural 0.8 to 1.2 seconds per move, once everybody has seen the last one', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRng(7))
    const { room, host } = open()
    room.addBot('TRADER')
    room.addBot('CAUTIOUS')
    host.play(room, { type: 'START_GAME' })

    const waits: number[] = []
    while (host.sync.state.phase !== 'GAME_OVER') {
      const { rev } = host.sync
      playSimply(room, host)
      if (host.sync.rev !== rev) continue
      const since = Date.now() + paceOf(host.sync.state.news).endMs
      vi.advanceTimersToNextTimer()
      waits.push(Date.now() - since)
    }
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(800)
    expect(Math.max(...waits)).toBeLessThanOrEqual(1200)
    expect(new Set(waits).size).toBeGreaterThan(50)
    expect(waits.length).toBeGreaterThan(100)
  })

  it('leave every walk its full time, even when the one before was cut short', () => {
    // No screen reports anything here, so the host has to end the second walk by itself.
    const { room, host, ids } = table((s) => ({
      ...setPlayer(s, s.players[0].id, { position: 4 }),
      decks: { ...s.decks, CHANCE: ['CHANCE-1'] }, // walk on to GO
    }))
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.2) // a 1 and a 2, onto the card
    host.play(room, { type: 'ROLL_DICE' })
    vi.advanceTimersByTime(WALK_MS - 100)
    host.play(room, { type: 'FINISH_MOVE' })
    vi.advanceTimersByTime(WALK_MS - 1)
    expect(host.sync.state.phase).toBe('MOVING')
    vi.advanceTimersByTime(1)
    expect(host.sync.state.phase).not.toBe('MOVING')
    expect(player(host.sync.state, ids.a).position).toBe(0)
  })

  it('end their walk when the host has seen it, unlike people with a screen of their own', () => {
    const { room, host, b, ids } = table((s) => skipTurn(s))
    vi.spyOn(Math, 'random').mockReturnValue(0.2) // always a double 2, onto the income tax
    b.play(room, { type: 'ROLL_DICE' })
    room.finishMove()
    expect(host.sync.state.phase).toBe('MOVING')
    room.drop(b)
    room.finishMove()
    expect(host.sync.action).toEqual({ type: 'FINISH_MOVE', playerId: ids.b })
    // Somebody else's turn to roll: there is no walk to end.
    const { rev } = host.sync
    room.finishMove()
    expect([host.sync.rev, host.sync.state.phase]).toEqual([rev, 'ROLL'])
  })

  it('are not silenced by people who keep bidding', () => {
    const { room, host, b } = (() => {
      const lobby = open()
      const guest = join(lobby.room, 'Bình')
      lobby.room.addBot('AGGRESSIVE')
      lobby.host.play(lobby.room, { type: 'START_GAME' })
      lobby.room.stop()
      const { state, ...rest } = lobby.latest()
      const again = open({ ...rest, state: landOn(state, LANDMARK) })
      return { ...again, b: join(again.room, 'Bình', 'CUB', guest.sync.you) }
    })()
    host.play(room, { type: 'DECLINE_BUY' })
    const bot = host.sync.state.players[2].id
    let amount = 0
    let hasBotBid = false
    for (let i = 0; i < 6 && !hasBotBid; i++) {
      amount = Math.max(amount, host.sync.state.auction!.highestBid) + 50
      const bidder = i % 2 ? host : b
      bidder.play(room, { type: 'PLACE_BID', amount })
      vi.advanceTimersByTime(500)
      hasBotBid = host.sync.action?.playerId === bot
    }
    expect(hasBotBid).toBe(true)
  })

  /** A bot on turn that already offered Bình a trade. */
  function withOffer() {
    const lobby = open()
    const guest = join(lobby.room, 'Bình')
    lobby.room.addBot('TRADER')
    lobby.host.play(lobby.room, { type: 'START_GAME' })
    lobby.room.stop()
    const { state, ...rest } = lobby.latest()
    const [, b, bot] = state.players.map((p) => p.id)
    const s = own(own(skipTurn(skipTurn(state)), bot, [HOAN_KIEM]), b, [LANDMARK])
    const none = { cash: 0, tiles: [], jailCards: 0 }
    const offered: GameState = {
      ...s,
      phase: 'END_TURN',
      canRoll: false,
      dice: [1, 2],
      trade: { id: '3-1', fromId: bot, toId: b, give: { ...none, cash: 1500 }, receive: { ...none, tiles: [LANDMARK] } },
      tradesThisTurn: 1,
    }
    const again = open({ ...rest, state: offered })
    return { ...again, bot, b: join(again.room, 'Bình', 'CUB', guest.sync.you) }
  }

  it('leave people time to think about an offer, then take it back and play on', () => {
    const { host, bot } = withOffer()
    vi.advanceTimersByTime(OFFER_MS - 1)
    expect(host.sync.state.trade).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(host.sync.state.trade).toBeNull()
    expect(host.sync.action).toMatchObject({ type: 'RESPOND_TRADE', playerId: bot, accept: false })
    vi.advanceTimersByTime(1200)
    expect(host.sync.action).toEqual({ type: 'END_TURN', playerId: bot })
  })

  it('go on right after an offer was accepted', () => {
    const { room, host, b, bot } = withOffer()
    vi.advanceTimersByTime(10_000)
    expect(b.play(room, { type: 'RESPOND_TRADE', tradeId: '3-1', accept: true })).toBeNull()
    expect(host.sync.state.properties[LANDMARK].ownerId).toBe(bot)
    vi.advanceTimersByTime(DEAL_MS + SPOTLIGHT_MS) // the seal, then the new monopoly
    expect(host.sync.action).toMatchObject({ type: 'RESPOND_TRADE', playerId: b.sync.you })
    vi.advanceTimersByTime(1200)
    expect(host.sync.action!.playerId).toBe(bot)
  })

  it('answer an offer from a person within the usual delay', () => {
    const { room, host, b } = withOffer()
    vi.advanceTimersByTime(OFFER_MS)
    room.stop()
    const { state } = host.sync
    const [a, , bot] = state.players.map((p) => p.id)
    const onHostTurn = { ...state, currentPlayerIndex: 0, phase: 'ROLL' as const, canRoll: true, pendingSteps: null }
    const secrets = { [a]: secretOf('An'), [b.sync.you]: secretOf('Bình') }
    const again = open({ version: SNAPSHOT_VERSION, rev: 1, savedAt: 0, secrets, matchMs: 0, state: onHostTurn })
    const none = { cash: 0, tiles: [], jailCards: 0 }
    again.host.play(again.room, { type: 'PROPOSE_TRADE', toId: bot, give: { ...none, cash: 1 }, receive: { ...none, tiles: [HOAN_KIEM] } })
    expect(again.host.sync.state.trade).not.toBeNull()
    vi.advanceTimersByTime(1200)
    expect(again.host.sync.action).toMatchObject({ type: 'RESPOND_TRADE', playerId: bot, accept: false })
  })

  it('play a whole game among themselves once everybody has left', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRng(4))
    const { room, host, b } = (() => {
      const lobby = open()
      const guest = join(lobby.room, 'Bình')
      lobby.room.addBot('AGGRESSIVE')
      lobby.room.addBot('TRADER')
      lobby.host.play(lobby.room, { type: 'START_GAME' })
      return { ...lobby, b: guest }
    })()
    room.receive(b, { type: 'BYE' })
    expect(host.sync.presence[b.sync.you]).toBe('STAND_IN')
    for (let i = 0; i < 40_000 && host.sync.state.phase !== 'GAME_OVER'; i++) {
      vi.advanceTimersByTime(1000)
      // The host keeps playing too, in the simplest way that is always legal.
      playSimply(room, host)
      host.inbox.splice(0, host.inbox.length - 1)
      b.inbox.length = 0
    }
    expect(host.sync.state.phase).toBe('GAME_OVER')
    vi.advanceTimersByTime(600_000)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('someone who is gone', () => {
  it('is replaced after a while, and takes over again on returning', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.2) // always rolls a double 2, onto the income tax
    const { room, host, b, ids } = table((s) => ({ ...s, phase: 'END_TURN', canRoll: false }))
    room.drop(b)
    vi.advanceTimersByTime(GRACE_MS - 5000)
    host.play(room, { type: 'END_TURN' })
    vi.advanceTimersByTime(4999)
    expect([host.sync.state.phase, host.sync.presence[ids.b]]).toEqual(['ROLL', 'OFFLINE'])
    vi.advanceTimersByTime(1)
    expect(host.sync.presence[ids.b]).toBe('STAND_IN')
    vi.advanceTimersByTime(1200)
    expect(host.sync.action).toEqual({ type: 'ROLL_DICE', playerId: ids.b })
    expect(player(host.sync.state, ids.b).bot).toBeNull()

    const back = join(room, 'Bình', 'CUB', ids.b)
    vi.advanceTimersByTime(WALK_MS + 10_000)
    // The walk was still finished, as it is for everyone. The second roll waits for Bình.
    expect(host.sync.action).toEqual({ type: 'FINISH_MOVE', playerId: ids.b })
    expect([host.sync.state.phase, host.sync.presence[ids.b]]).toEqual(['ROLL', 'ONLINE'])
    expect(back.play(room, { type: 'ROLL_DICE' })).toBeNull()
  })

  it('is replaced at once after saying goodbye', () => {
    const { room, host, b, ids } = table((s) => skipTurn(s))
    room.receive(b, { type: 'BYE' })
    room.drop(b)
    expect(host.sync.presence[ids.b]).toBe('STAND_IN')
    vi.advanceTimersByTime(1200)
    expect(host.sync.action).toEqual({ type: 'ROLL_DICE', playerId: ids.b })
  })

  it('does not hold up a debt that is theirs to pay', () => {
    const { room, host, b, ids } = table((s, { a, b: bId }) =>
      landOn(own(setPlayer(own(skipTurn(s), a, [LANDMARK, HOAN_KIEM]), bId, { cash: 250 }), bId, [5]), LANDMARK),
    )
    expect(host.sync.state.phase).toBe('DEBT_RESOLUTION')
    room.drop(b)
    vi.advanceTimersByTime(GRACE_MS + 1200)
    expect(host.sync.action).toEqual({ type: 'MORTGAGE', playerId: ids.b, tile: 5 })
    expect(host.sync.state.phase).toBe('END_TURN')
  })
})

describe('host reload', () => {
  it('carries on from the last snapshot with everyone in their seats', () => {
    const before = table((s) => landOn(s, LANDMARK))
    before.host.play(before.room, { type: 'DECLINE_BUY' })
    before.b.play(before.room, { type: 'PLACE_BID', amount: 100 })
    vi.advanceTimersByTime(7000)
    before.room.stop()

    const { room, host } = open(JSON.parse(JSON.stringify(before.latest())))
    expect(host.sync.state).toEqual(before.host.sync.state)
    expect(host.sync.rev).toBeGreaterThan(before.host.sync.rev)
    expect(host.sync.auctionMsLeft).toBe(AUCTION_MS)
    expect(host.sync.presence).toEqual({
      [before.ids.a]: 'ONLINE',
      [before.ids.b]: 'OFFLINE',
      [before.ids.c]: 'OFFLINE',
    })
    const b = join(room, 'Bình', 'CUB', before.ids.b)
    expect(b.sync.you).toBe(before.ids.b)
    vi.advanceTimersByTime(AUCTION_MS)
    expect(host.sync.state.properties[LANDMARK].ownerId).toBe(before.ids.b)
    vi.advanceTimersByTime(GRACE_MS)
    expect(host.sync.presence[before.ids.c]).toBe('STAND_IN') // never came back
  })

  it('stops completely when the page goes away', () => {
    const [walking, bidding] = [table(), table((s) => landOn(s, LANDMARK))]
    walking.host.play(walking.room, { type: 'ROLL_DICE' })
    bidding.host.play(bidding.room, { type: 'DECLINE_BUY' })
    for (const { room, b } of [walking, bidding]) room.drop(b)
    // The walk, the auction, and in both rooms the clock of the game and Bình's time to come back.
    expect(vi.getTimerCount()).toBe(6)
    for (const { room } of [walking, bidding]) room.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('clocks after a reload', () => {
  const none = { cash: 0, tiles: [], jailCards: 0 }
  /** F5 so many seconds into the situation, with another 40 s until the page is back. */
  function reload(t: ReturnType<typeof table>, seconds: number) {
    vi.advanceTimersByTime(seconds * 1000)
    t.room.checkpoint()
    t.room.stop()
    vi.advanceTimersByTime(40_000)
    t.room.checkpoint() // a page that is gone has nothing more to say
    return open(JSON.parse(JSON.stringify(t.latest())))
  }

  it('go on with a purchase from where they were, however often somebody reloads', () => {
    const t = table((s) => landOn(s, LANDMARK))
    const [start, turn] = [t.host.sync.matchElapsedSec!, t.host.sync.turnRemainingSec!]
    const once = reload(t, 8)
    expect(once.host.sync.turnRemainingSec).toBeCloseTo(turn - 8, 5)
    expect(once.host.sync.matchElapsedSec).toBeCloseTo(start + 8, 5)
    const twice = reload({ ...t, ...once }, 7)
    expect(twice.host.sync.turnRemainingSec).toBeCloseTo(turn - 15, 5)
    vi.advanceTimersByTime((turn - 15) * 1000)
    expect(twice.host.sync.action).toMatchObject({ type: 'DECLINE_BUY' })
    // What comes next is a new decision.
    expect(twice.host.sync.auctionMsLeft).toBe(AUCTION_MS)
  })

  it('go on with an auction', () => {
    const t = table((s) => landOn(s, LANDMARK))
    t.host.play(t.room, { type: 'DECLINE_BUY' })
    const { host, room } = reload(t, 7)
    expect(host.sync.auctionMsLeft).toBe(3000)
    host.play(room, { type: 'PLACE_BID', amount: 100 })
    expect(host.sync.auctionMsLeft).toBe(AUCTION_MS)
  })

  it('go on with a debt, which is paid only once', () => {
    const t = table((s, { a, b }) => landOn(own(own(setPlayer(s, a, { cash: 0 }), a, [5, 15]), b, [HOAN_KIEM]), HOAN_KIEM))
    const { host, room, latest } = reload(t, 12)
    expect(host.sync).toMatchObject({ turnRemainingSec: 8, state: { phase: 'DEBT_RESOLUTION' } })
    host.play(room, { type: 'MORTGAGE', tile: 5 })
    host.play(room, { type: 'MORTGAGE', tile: 15 })
    const paid = player(host.sync.state, t.ids.b).cash
    expect(host.sync.state.phase).toBe('END_TURN')
    const again = reload({ ...t, room, host, latest }, 1)
    expect(player(again.host.sync.state, t.ids.b).cash).toBe(paid)
  })

  it('go on with an offer, and then with what it has left of the turn', () => {
    const t = table((s, { b }) => own(s, b, [LANDMARK]))
    vi.advanceTimersByTime(4000)
    t.host.play(t.room, { type: 'PROPOSE_TRADE', toId: t.ids.b, give: { ...none, cash: 100 }, receive: { ...none, tiles: [LANDMARK] } })
    expect(t.b.sync).toMatchObject({ offerMsLeft: OFFER_MS, turnRemainingSec: null })
    const { host } = reload(t, 10)
    expect(host.sync).toMatchObject({ offerMsLeft: OFFER_MS - 10_000, turnRemainingSec: null })
    vi.advanceTimersByTime(OFFER_MS - 10_000)
    expect(host.sync.action).toMatchObject({ type: 'RESPOND_TRADE', playerId: t.ids.a, accept: false })
    expect(host.sync).toMatchObject({ offerMsLeft: null, turnRemainingSec: 11 })
  })

  it('start afresh with a snapshot of an older build, and with nothing but the last move', () => {
    const t = table((s) => landOn(s, LANDMARK))
    vi.advanceTimersByTime(9000)
    t.room.stop()
    const { version, rev, state, secrets, matchMs, savedAt } = t.latest()
    const { host, room } = open({ version, rev, state, secrets, matchMs, savedAt })
    expect(host.sync.turnRemainingSec).toBe(20)
    expect(join(room, 'Bình', 'CUB', t.ids.b).sync.you).toBe(t.ids.b)
  })

  it('cannot be won back by hiding the page of an offline game', () => {
    const { room, host } = open()
    room.addBot('TRADER')
    host.play(room, { type: 'START_GAME' })
    vi.advanceTimersByTime(INTRO_MS + 5000)
    for (let i = 0; i < 3; i++) {
      room.setPaused(true)
      vi.advanceTimersByTime(60_000)
      room.setPaused(false)
    }
    expect(host.sync).toMatchObject({ turnRemainingSec: 10, matchElapsedSec: 5 })
  })

  it('are written down as they were when the page was hidden', () => {
    const { room, host, latest } = open()
    room.addBot('TRADER')
    host.play(room, { type: 'START_GAME' })
    vi.advanceTimersByTime(INTRO_MS + 5000)
    room.setPaused(true)
    vi.advanceTimersByTime(600_000)
    room.checkpoint()
    expect(open(latest()).host.sync).toMatchObject({ turnRemainingSec: 10, matchElapsedSec: 5 })
  })
})

describe('offers between people', () => {
  const none = { cash: 0, tiles: [], jailCards: 0 }
  const offered = () => {
    const t = table((s, { a, b }) => own(own(s, a, [5]), b, [LANDMARK]))
    const [mine, theirs] = [{ ...none, cash: 100 }, { ...none, tiles: [LANDMARK] }]
    return { ...t, propose: () => t.host.play(t.room, { type: 'PROPOSE_TRADE', toId: t.ids.b, give: mine, receive: theirs }) }
  }

  it('stop the clock of the turn, which goes on from there after the answer', () => {
    const { room, host, b, propose } = offered()
    vi.advanceTimersByTime(3000)
    expect(propose()).toBeNull()
    vi.advanceTimersByTime(9000)
    const tradeId = host.sync.state.trade!.id
    expect(b.play(room, { type: 'RESPOND_TRADE', tradeId, accept: false })).toBeNull()
    expect(host.sync).toMatchObject({ turnRemainingSec: 12, offerMsLeft: null })
  })

  it('cannot be used to play for time', () => {
    const { host, propose, ids } = offered()
    let waited = 0
    while (propose() === null) {
      vi.advanceTimersByTime(OFFER_MS)
      waited++
    }
    expect(waited).toBe(5)
    expect(host.sync.answer!.error).toMatch(/đã ra giá đủ 5 lần/)
    expect(host.sync.turnRemainingSec).toBe(15)
    vi.advanceTimersByTime(15_000)
    expect(host.sync.action).toEqual({ type: 'ROLL_DICE', playerId: ids.a })
  })

  it('leave a moment to look at the answer even at the very end of a turn', () => {
    const { host, propose } = offered()
    vi.advanceTimersByTime(14_900)
    propose()
    vi.advanceTimersByTime(OFFER_MS)
    expect(host.sync.turnRemainingSec).toBe(5)
  })

  it('give a counter-offer the full time as well, and take it back in the name of who made it', () => {
    const { room, host, b, propose, ids } = offered()
    propose()
    vi.advanceTimersByTime(OFFER_MS - 1000)
    const tradeId = host.sync.state.trade!.id
    const terms = { give: { ...none, tiles: [LANDMARK] }, receive: { ...none, cash: 900 } }
    expect(b.play(room, { type: 'COUNTER_TRADE', tradeId, ...terms })).toBeNull()
    expect(host.sync).toMatchObject({ offerMsLeft: OFFER_MS, state: { trade: { isCounter: true, give: { cash: 900 } } } })
    vi.advanceTimersByTime(OFFER_MS)
    expect(host.sync.action).toMatchObject({ type: 'RESPOND_TRADE', playerId: ids.b, accept: false })
  })

  it('are gone when their proposer goes bankrupt or the match ends', () => {
    const { room, host, propose } = offered()
    propose()
    room.setMatchRemainingSec(1)
    vi.advanceTimersByTime(1000)
    expect(host.sync).toMatchObject({ offerMsLeft: null, state: { phase: 'GAME_OVER', trade: null } })
    vi.advanceTimersByTime(OFFER_MS)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('the pace of bots', () => {
  it.each([1, 2, 3, 10] as const)('can be %i times as fast, without touching the time of people', (rate) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5) // a double 4, and exactly a second to think
    const { room, host } = open()
    room.addBot('TRADER')
    room.setBotRate(rate)
    host.play(room, { type: 'START_GAME' })
    host.play(room, { type: 'ROLL_DICE' })
    expect(host.sync.rate).toBe(1)
    host.play(room, { type: 'FINISH_MOVE' })
    host.play(room, { type: 'BUY_PROPERTY' })
    host.play(room, { type: 'ROLL_DICE' })
    host.play(room, { type: 'FINISH_MOVE' })
    host.play(room, { type: 'DECLINE_BUY' })
    host.play(room, { type: 'PASS_BID' })
    while (host.sync.state.phase === 'AUCTION') vi.advanceTimersByTime(10)
    if (host.sync.state.phase === 'ROLL') return room.stop()
    const { matchElapsedSec } = host.sync
    host.play(room, { type: 'END_TURN' })
    const { rev } = host.sync
    vi.advanceTimersByTime(1000 / rate - 1)
    expect(host.sync.rev).toBe(rev)
    vi.advanceTimersByTime(1)
    expect(host.sync).toMatchObject({ rate, action: { type: 'ROLL_DICE' } })
    expect(host.sync.matchElapsedSec).toBeCloseTo(matchElapsedSec! + 1 / rate, 2)
  })
})

describe('the same people once more', () => {
  const over = () => {
    const t = table()
    t.room.setMatchRemainingSec(1)
    vi.advanceTimersByTime(1000)
    expect(t.host.sync.state.phase).toBe('GAME_OVER')
    return t
  }

  it('meet in the lobby again, without whoever has left, and with nothing of the last match', () => {
    const { room, host, b, c, ids } = over()
    const { gameId, matchLengthSec } = host.sync
    expect(matchLengthSec).toBe(900)
    room.receive(b, { type: 'READY', isReady: true })
    room.receive(c, { type: 'BYE' })
    room.rematch()
    expect(b.sync.state).toMatchObject({ phase: 'LOBBY', hostId: ids.a, turn: 1 })
    expect(b.sync.state.isTampered).toBeUndefined()
    expect(b.sync.state.players.map((p) => [p.name, p.cash])).toEqual([['An', 2000], ['Bình', 2000]])
    expect(b.sync).toMatchObject({ ready: [], matchElapsedSec: null, matchLengthSec: null })
    expect(b.sync.gameId).not.toBe(gameId)
    room.setRules({ ...NO_RULES, startingCash: 5000 })
    expect(host.play(room, { type: 'START_GAME' })).toBeNull()
    expect(b.sync.state).toMatchObject({ phase: 'ROLL', rules: { startingCash: 5000 } })
    expect(b.sync.matchElapsedSec).toBe(-INTRO_MS / 1000)
  })

  it('cannot be asked for in the middle of a match', () => {
    const { room, host } = table()
    const { rev } = host.sync
    room.rematch()
    expect(host.sync.rev).toBe(rev)
  })
})

describe('talking', () => {
  it('has a limit, so that nobody can flood the table', () => {
    const { room, host, b } = table()
    const heard = () => host.inbox.filter((m) => m.type === 'CHAT_MSG' || m.type === 'EMOTE').length
    for (let i = 0; i < 20; i++) room.receive(b, i % 2 ? { type: 'CHAT_MSG', text: 'alo' } : { type: 'EMOTE', emote: '👏' })
    expect(heard()).toBe(5)
    room.receive(host, { type: 'CHAT_MSG', text: 'gì?' }) // everybody has a limit of their own
    expect(heard()).toBe(6)
    vi.advanceTimersByTime(8000)
    room.receive(b, { type: 'CHAT_MSG', text: 'alo' })
    expect(heard()).toBe(7)
  })

  it('shows who is ready, to everybody', () => {
    const { room, host } = open()
    const b = join(room, 'Bình')
    room.receive(b, { type: 'READY', isReady: true })
    expect(host.sync.ready).toEqual([b.sync.you])
    room.receive(b, { type: 'READY', isReady: 'no' })
    expect(host.sync.ready).toEqual([])
  })
})

describe('the story of the match', () => {
  it('is told to whoever comes back, in messages that PeerJS can carry', () => {
    const { room, host, b, ids } = table()
    for (let i = 0; i < 130; i++) room.admin({ type: 'ADMIN_SET_CASH', playerId: ids.a, amount: 1000 + i })
    room.drop(b)
    const again = join(room, 'Bình', 'CUB', ids.b)
    const parts = again.inbox.filter((m) => m.type === 'CHRONICLE')
    expect(parts.map(({ isFirst }) => isFirst)).toEqual([true, false, false, false])
    expect(parts.flatMap(({ entries }) => entries)).toHaveLength(100)
    for (const part of parts) expect(JSON.stringify(part).length).toBeLessThan(12_000)
    expect(host.sync.state.isTampered).toBe(true)
  })
})

describe('another host', () => {
  /** Bình carries on with what every screen knows: no secret but his own. */
  function taken() {
    const { room, b, ids, latest } = table()
    vi.advanceTimersByTime(2000)
    room.stop()
    const oldSecret = latest().secrets[ids.a]
    const { state, rev, seals, term } = b.sync
    const next = open({
      version: SNAPSHOT_VERSION, rev, state: { ...state, hostId: ids.b }, secrets: { [ids.b]: secretOf('Bình') },
      seals, term: term + 1, matchMs: 2000, savedAt: 0,
    })
    return { ...next, oldSecret, ids }
  }

  it('recognises everybody by their seal, and hands out no seat without the secret', () => {
    const { room, host, ids, oldSecret } = taken()
    expect(host.sync).toMatchObject({ you: ids.b, term: 1, matchElapsedSec: 2 })
    const thief = new Phone()
    room.receive(thief, { type: 'JOIN_REQUEST', name: 'Chi', token: 'PHIN', playerId: ids.c, secret: secretOf('Dũng') })
    expect(thief.goodbye).toMatch(/đã bắt đầu/)
    expect(join(room, 'Chi', 'PHIN', ids.c).sync.you).toBe(ids.c)
    const old = new Phone() // a guest like any other from now on
    room.receive(old, { type: 'JOIN_REQUEST', name: 'An', token: 'PHO', playerId: ids.a, secret: oldSecret, term: 0 })
    expect(old.sync.you).toBe(ids.a)
    expect(host.sync.presence).toEqual({ [ids.a]: 'ONLINE', [ids.b]: 'ONLINE', [ids.c]: 'ONLINE' })
  })

  it('remembers the seals of those who have not come back yet', () => {
    const { room, latest, ids } = taken()
    room.stop()
    expect(Object.keys(latest().secrets)).toEqual([ids.b])
    const again = open(JSON.parse(JSON.stringify(latest())))
    expect(join(again.room, 'Chi', 'PHIN', ids.c).sync).toMatchObject({ you: ids.c, term: 1 })
  })

  it('makes a room out of storage give way, but not to a stranger', () => {
    const { room, latest, ids } = table()
    room.stop()
    const onOutdated = vi.fn()
    const again = new HostRoom(latest(), new Phone(), () => {}, onOutdated)
    const ask = (secret: string) => again.receive(new Phone(), { type: 'JOIN_REQUEST', name: 'x', token: 'CUB', playerId: ids.b, secret, term: 1 })
    ask(secretOf('Dũng'))
    expect(onOutdated).not.toHaveBeenCalled()
    ask(secretOf('Bình'))
    expect(onOutdated).toHaveBeenCalledOnce()
    again.stop()
  })
})

/** The simplest legal move for the host, whose screen also reports every walk as soon as it begins. */
function playSimply(room: HostRoom, phone: Phone): void {
  room.finishMove()
  const { state, you } = phone.sync
  const tiles = Object.keys(state.properties).map(Number)
  const moves: Move[] = [
    { type: 'RESPOND_TRADE', tradeId: state.trade?.id ?? '', accept: false },
    { type: 'PASS_BID' },
    ...tiles.map((tile): Move => ({ type: 'APPLY_FESTIVAL', tile })),
    ...tiles.map((tile): Move => ({ type: 'APPLY_BLACKOUT', tile })),
    { type: 'DECLARE_BANKRUPTCY' },
    ...(state.phase === 'DEBT_RESOLUTION'
      ? tiles.flatMap((tile): Move[] => [{ type: 'MORTGAGE', tile }, { type: 'SELL_HOUSE', tile }])
      : []),
    { type: 'DECLINE_BUY' },
    { type: 'DECLINE_BUYOUT' },
    { type: 'ROLL_DICE' },
    { type: 'FINISH_MOVE' },
    { type: 'END_TURN' },
  ]
  const move = moves.find((m) => !getActionError(state, { ...m, playerId: you } as GameAction))
  if (move) phone.play(room, move)
}
