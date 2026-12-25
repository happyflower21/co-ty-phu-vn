import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OWNABLE_TILES } from '../../engine/boardData'
import { getActionError } from '../../engine/reducer'
import type { GameAction } from '../../engine/types'
import { NO_RULES, seededRng } from '../../engine/__tests__/helpers'
import { MultiplayerGame } from '../multiplayerGame'
import { DICE_MS } from '../pace'
import { parseRoomCode, type Move } from '../protocol'
import { FakePeer, FakeStorage, resetNetwork, server } from './fakePeer'

vi.mock('peerjs', async () => ({ Peer: (await import('./fakePeer')).FakePeer }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  resetNetwork()
})
afterEach(() => vi.restoreAllMocks())

const wait = (ms: number) => void vi.advanceTimersByTime(ms)
const SOON = 200
const AN = { name: 'An', token: 'PHO', dice: 'CREAM' } as const
const BINH = { name: 'Bình', token: 'CUB', dice: 'WOOD' } as const
const LOST = 'network: Lost connection to server.'
const SILENT = 'timeout: 0.peerjs.com không trả lời sau 8 giây.'
const storage = () => new FakeStorage() as unknown as Storage

/** One browser tab. `reload` is F5: the page's memory is gone, its storage is not. */
class Tab {
  game: MultiplayerGame
  readonly session: Storage
  readonly local: Storage
  constructor(local = storage(), session = storage()) {
    this.local = local
    this.session = session
    this.game = new MultiplayerGame(session, local)
  }
  get view() {
    return this.game.getView()
  }
  get peer() {
    return FakePeer.all.findLast((p) => p.connections.some((c) => this.peers.includes(p) && c))!
  }
  private readonly peers: FakePeer[] = []
  /** Runs something that opens connections, and remembers which ones belong to this tab. */
  track(action: () => void): this {
    const known = FakePeer.all.length
    action()
    this.peers.push(...FakePeer.all.slice(known))
    return this
  }
  open(invitedTo: string | null = null): this {
    return this.track(() => this.game.resume(invitedTo))
  }
  close(): void {
    this.game.suspend()
  }
  reload(): this {
    this.close()
    this.game = new MultiplayerGame(this.session, this.local)
    return this.open(this.view.roomCode)
  }
  play(move: Move): boolean {
    return this.game.play(move)
  }
}

function hostRoom(name = 'An') {
  const host = new Tab().open()
  host.track(() => host.game.createRoom({ ...AN, name }))
  wait(SOON)
  return { host, code: host.view.roomCode! }
}

function guest(code: string, name = 'Bình') {
  const tab = new Tab()
  tab.track(() => tab.game.joinRoom(code, { ...BINH, name }))
  wait(SOON)
  return tab
}

/** An (host, on turn) and Bình, right after the start. */
function game() {
  const { host, code } = hostRoom()
  const b = guest(code)
  host.play({ type: 'START_GAME' })
  wait(SOON)
  return { host, b, code }
}

const ALL_RULES = { ...NO_RULES, speedMode: true, freeParkingJackpot: true, doubleGoBonus: true }
const HA_GIANG = 3
const rollOneAndTwo = () => vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.2)

describe('getting together', () => {
  it('opens a room under four capital letters, and an invite link leads straight into it', () => {
    const { host, code } = hostRoom()
    expect(code).toMatch(/^[A-Z]{4}$/)
    expect(server.peers.has(`cotyphuvn-${code}`)).toBe(true)
    expect(host.view).toMatchObject({ status: 'ONLINE', isHost: true, isBusy: false })

    const b = new Tab().open(parseRoomCode(`https://example.com/?room=${code.toLowerCase()}`))
    expect(b.view).toMatchObject({ status: 'CONNECTING', roomCode: code })
    wait(SOON)
    expect(b.view).toMatchObject({ status: 'ONLINE', isHost: false, roomCode: code })
    expect(b.view.state!.players.map((p) => p.name)).toEqual(['An', 'Khách'])
    expect(b.view.state).toEqual(host.view.state)
  })

  it('moves a new room to another code when the first one is taken', () => {
    new FakePeer('cotyphuvn-BBBB')
    wait(SOON)
    const random = vi.spyOn(Math, 'random')
    for (let i = 0; i < 4; i++) random.mockReturnValueOnce(0)
    const { host, code } = hostRoom()
    expect(code).not.toBe('BBBB')
    expect(host.view.status).toBe('ONLINE')
    expect(guest(code).view.status).toBe('ONLINE')
  })

  it('does not go on changing codes forever', () => {
    new FakePeer('cotyphuvn-BBBB')
    wait(SOON)
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    const tab = new Tab().open()
    tab.game.createRoom(AN)
    wait(7999)
    expect(tab.view.status).toBe('CONNECTING')
    wait(1)
    expect(tab.view.status).toBe('IDLE')
    expect(tab.view.notice).toContain(SILENT)
    random.mockRestore()
    wait(5000)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([true, false])('says so when the room does not exist (server reports it: %s)', (reportsMissing) => {
    server.reportsMissing = reportsMissing
    const b = guest('XXXX')
    wait(14_000)
    expect(b.view.status).toBe('CONNECTING')
    wait(1000)
    expect(b.view).toMatchObject({ status: 'IDLE', roomCode: null })
    expect(b.view.notice).toMatch(/Không tìm thấy phòng XXXX/)
  })

  it.each([
    ['turns us away', { isUp: false }, 20, LOST],
    ['stays silent', { isSilent: true }, 8000, SILENT],
  ])('does not hang when the PeerJS server %s, but says what is wrong', (_, mood, ms, cause) => {
    Object.assign(server, mood)
    const tab = new Tab().open()
    for (const start of [tab.game.createRoom, tab.game.joinRoom.bind(null, 'BCFG')]) {
      start(AN)
      wait(ms - 1)
      expect(tab.view).toMatchObject({ status: 'CONNECTING', notice: null })
      wait(1)
      expect(tab.view).toMatchObject({ status: 'IDLE', roomCode: null })
      expect(tab.view.notice).toMatch(/^Không nối được tới máy chủ ghép phòng.*\nMã lỗi /)
      expect(tab.view.notice!.endsWith(cause)).toBe(true)
      expect(console.error).toHaveBeenLastCalledWith(`[PeerJS] ${cause}`)
    }
    wait(60_000)
    expect(server.requests).toBe(2) // no further attempts behind the player's back
    expect(vi.getTimerCount()).toBe(0)

    Object.assign(server, { isUp: true, isSilent: false })
    tab.game.createRoom(AN)
    wait(60_000)
    expect(tab.view).toMatchObject({ status: 'ONLINE', notice: null })
    expect(server.requests).toBe(3)
  })

  it('says so when the browser cannot play online at all', () => {
    const tab = new Tab().open()
    for (const start of [tab.game.createRoom, tab.game.joinRoom.bind(null, 'BCFG')]) {
      start(AN)
      FakePeer.all.at(-1)!.fail('browser-incompatible', 'No WebRTC')
      expect(tab.view.status).toBe('IDLE')
      expect(tab.view.notice).toMatch(/^Trình duyệt này .*\nMã lỗi browser-incompatible: No WebRTC$/)
    }
    const { host } = hostRoom()
    host.reload()
    FakePeer.all.at(-1)!.fail('browser-incompatible', 'No WebRTC')
    expect(host.view.status).toBe('IDLE')
  })

  it('says so when the room is full or has started', () => {
    const { host, code } = hostRoom()
    for (const bot of ['TRADER', 'TRADER', 'TRADER'] as const) host.game.addBot(bot)
    expect(guest(code).view).toMatchObject({ status: 'IDLE', notice: 'Phòng đã đủ 4 người.' })
    host.play({ type: 'START_GAME' })
    expect(guest(code).view.notice).toMatch(/đã bắt đầu/)
  })

  it('blames the network only when it is the network', () => {
    const { code } = hostRoom()
    server.isBlocked = true
    const b = guest(code)
    wait(15_000)
    expect(b.view.status).toBe('IDLE')
    expect(b.view.notice).toMatch(/Không kết nối được/)
    expect(b.peer.connections).toHaveLength(1) // no point in calling again a host who has answered

    // PeerJS may know earlier, and does not always have words for it.
    guest(code).peer.connections[0].emit('error', { type: 'negotiation-failed', message: 'Failed.' })
    expect(console.error).toHaveBeenLastCalledWith('[PeerJS] negotiation-failed: Failed.')
    const d = guest(code)
    d.peer.emit('error', { type: 'webrtc', message: '' })
    expect(d.view.notice).toMatch(/^Không kết nối được tới phòng.*\nMã lỗi webrtc$/)
  })

  it.each([true, false])('gets in once a host who was away for a moment is back (server reports it: %s)', (reportsMissing) => {
    server.reportsMissing = reportsMissing
    const { host, code } = hostRoom()
    host.close()
    const b = guest(code)
    wait(8000)
    expect(b.view.status).toBe('CONNECTING')
    host.reload()
    wait(4000)
    expect([host.view.status, b.view.status]).toEqual(['ONLINE', 'ONLINE'])
    expect(host.view.state!.players.map((p) => p.name)).toEqual(['An', 'Bình'])
    expect(b.view.state).toEqual(host.view.state)
  })

  it('takes one seat even when several calls get through to a slow host', () => {
    const { host, code } = hostRoom()
    server.answerMs = 3500 // Bình calls again after 3 s
    const b = guest(code)
    wait(12_000)
    expect(b.view).toMatchObject({ status: 'ONLINE', notice: null })
    expect(b.view.state).toEqual(host.view.state)
    expect(host.view.state!.players.map((p) => p.name)).toEqual(['An', 'Bình'])
  })

  it('can be called off while still connecting', () => {
    const b = guest('XXXX')
    b.game.leaveRoom()
    wait(60_000)
    expect(b.view).toMatchObject({ status: 'IDLE', notice: null })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves nothing behind when called off before the PeerJS server has answered', () => {
    server.isSilent = true
    const tab = new Tab().open()
    for (const start of [tab.game.createRoom, tab.game.joinRoom.bind(null, 'XXXX')]) {
      start(AN)
      wait(7900)
      tab.game.leaveRoom()
      wait(60_000)
      expect(tab.view).toMatchObject({ status: 'IDLE', notice: null })
    }
    expect(vi.getTimerCount()).toBe(0)
    expect(console.error).not.toHaveBeenCalled()
  })

  it('refuses connections that could carry more than plain JSON', () => {
    const { code, host } = hostRoom()
    const odd = new FakePeer()
    wait(SOON)
    const conn = odd.connect(`cotyphuvn-${code}`, { reliable: true, serialization: 'binary' })
    wait(SOON)
    conn.send({ type: 'JOIN_REQUEST', name: 'Lạ', token: 'CUB', playerId: null, secret: 'x'.repeat(32) })
    wait(SOON)
    expect(host.view.state!.players).toHaveLength(1)
  })

  it('recognises codes and pasted invite links', () => {
    expect(['bcfg', ' BCFG ', 'https://x.vn/?room=bcfg', 'https://x.vn/?a=1&room=BCFG#top'].map(parseRoomCode))
      .toEqual(['BCFG', 'BCFG', 'BCFG', 'BCFG'])
    expect([null, '', 'BCF', 'BCFGH', 'BC1G', 'https://x.vn/?room=BC'].map(parseRoomCode))
      .toEqual([null, null, null, null, null, null])
  })
})

describe('playing', () => {
  it('sends one move at a time and unlocks with the answer', () => {
    const { host, b } = game()
    host.play({ type: 'ROLL_DICE' })
    wait(SOON)
    const { rev } = b.view
    expect(b.play({ type: 'ROLL_DICE' })).toBe(true)
    expect(b.view.isBusy).toBe(true)
    expect([b.play({ type: 'ROLL_DICE' }), b.play({ type: 'END_TURN' })]).toEqual([false, false])
    wait(SOON)
    expect(b.view).toMatchObject({ isBusy: false, notice: 'Chưa làm được việc này lúc này.', rev })
    // News of the host's move overtakes the answer to ours, and carries the answer to our last one.
    expect(b.play({ type: 'END_TURN' })).toBe(true)
    host.play({ type: 'FINISH_MOVE' })
    wait(30)
    expect(b.view).toMatchObject({ isBusy: true, notice: null, rev: rev + 1 })
    wait(20)
    expect(b.view.isBusy).toBe(false)
  })

  it('hears about the end of a walk from the player who is walking, and once', () => {
    const { host, b } = game()
    rollOneAndTwo()
    host.play({ type: 'ROLL_DICE' })
    wait(SOON)
    const { rev } = host.view
    b.game.finishMove()
    wait(SOON)
    expect(host.view).toMatchObject({ rev, state: { phase: 'MOVING' } })
    host.game.finishMove()
    host.game.finishMove()
    expect(host.view).toMatchObject({ rev: rev + 1, state: { phase: 'ACTION' } })

    host.play({ type: 'BUY_PROPERTY' })
    host.play({ type: 'END_TURN' })
    wait(SOON)
    rollOneAndTwo()
    b.play({ type: 'ROLL_DICE' })
    wait(SOON)
    host.game.finishMove()
    expect(host.view.state!.phase).toBe('MOVING')
    // Its report crosses the host's own, which comes from the timer: too late, but nobody's fault.
    wait(10_000 - SOON - 10)
    b.game.finishMove()
    expect(b.view.isBusy).toBe(false)
    wait(SOON)
    expect(b.view.state!.phase).not.toBe('MOVING')
    expect(b.view.notice).toBeNull()
  })

  it('never lets the host wait for itself', () => {
    const { host } = game()
    expect(host.play({ type: 'END_TURN' })).toBe(true)
    expect(host.view).toMatchObject({ isBusy: false, notice: 'Chưa làm được việc này lúc này.' })
    host.play({ type: 'ROLL_DICE' })
    expect(host.view).toMatchObject({ isBusy: false, notice: null })
    expect(host.view.state!.phase).toBe('MOVING')
  })

  it('shows everyone exactly the same game, one state after the other', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRng(11))
    const { host, code } = hostRoom()
    host.game.setRules(ALL_RULES)
    const [b, c] = [guest(code), guest(code, 'Chi')]
    host.game.addBot('AGGRESSIVE')
    host.play({ type: 'START_GAME' })
    wait(SOON)
    const tabs = [host, b, c]
    const [first] = tabs.map((tab) => tab.view.rev)
    const seen = tabs.map(() => [] as string[]) // every state, in the order it showed up on that screen
    tabs.forEach((tab, i) =>
      tab.game.subscribe(() => {
        const { rev, state } = tab.view
        if (rev - first === seen[i].length + 1) seen[i].push(JSON.stringify(state))
        else expect(rev - first).toBe(seen[i].length) // the same state again, never a skipped one
      }),
    )

    const pick = seededRng(12)
    for (let i = 0; i < 6000 && host.view.state!.phase !== 'GAME_OVER'; i++) {
      for (const tab of tabs) {
        const moves = legalMoves(tab)
        if (moves.length > 0 && pick() < 0.7) tab.play(moves[Math.floor(pick() * moves.length)])
        // Every screen shows every walk; the game must move on once, not three times.
        if (pick() < 0.7) tab.game.finishMove()
      }
      wait(300)
    }
    wait(SOON)
    expect(seen[0].length).toBeGreaterThan(1000)
    expect(seen[1]).toEqual(seen[0])
    expect(seen[2]).toEqual(seen[0])
    expect(c.view.news.length).toBeLessThan(30) // only the latest ones
  })

  it('lets the host change the game from the dashboard, and nobody else', () => {
    const { host, b } = game()
    const { rev } = host.view
    const cash = (tab: Tab) => tab.view.state!.players.map((p) => p.cash)
    expect(b.game.admin.act({ type: 'ADMIN_SET_CASH', playerId: b.view.myId!, amount: 9000 })).toMatch('Chỉ chủ phòng')
    b.game.admin.pauseTimers(true)
    b.game.admin.setTurnLimit(false)
    b.play({ type: 'ADMIN_SET_CASH', playerId: b.view.myId, amount: 9000 } as unknown as Move)
    wait(SOON)
    expect([host.view.rev, host.view.clocksStoppedAt, b.view.hasTurnLimit, cash(host)]).toEqual([rev, null, true, [2000, 2000]])

    expect(host.game.admin.act({ type: 'ADMIN_SET_CASH', playerId: b.view.myId!, delta: 500 })).toBeNull()
    wait(SOON)
    expect([cash(host), cash(b)]).toEqual([[2000, 2500], [2000, 2500]])
    expect(b.view.news.at(-1)!.event).toMatchObject({ kind: 'ADMIN', playerId: b.view.myId })
    host.game.admin.pauseTimers(true)
    wait(SOON)
    expect([host.view.clocksStoppedAt, b.view.clocksStoppedAt].map((at) => typeof at)).toEqual(['number', 'number'])
  })

  it('counts an auction down on every screen', () => {
    const { host, b } = game()
    rollOneAndTwo()
    host.play({ type: 'ROLL_DICE' })
    host.game.finishMove()
    host.play({ type: 'DECLINE_BUY' })
    wait(SOON)
    const secondsLeft = (tab: Tab) => Math.round((tab.view.auctionEndsAt! - Date.now()) / 1000)
    expect([secondsLeft(host), secondsLeft(b)]).toEqual([10, 10])
    wait(5000)
    b.play({ type: 'PLACE_BID', amount: 50 })
    wait(SOON)
    expect([secondsLeft(host), secondsLeft(b)]).toEqual([10, 10])
    wait(10_000)
    expect([host.view.auctionEndsAt, b.view.auctionEndsAt]).toEqual([null, null])
    expect(host.view.state!.properties[HA_GIANG].ownerId).toBe(b.view.myId)
  })

  it('times turns and the game on every screen', () => {
    const { host, b } = game()
    const left = (tab: Tab) =>
      [tab.view.turnEndsAt, tab.view.matchStartedAt].map((time) => time && Math.round((time - Date.now()) / 100) / 10)
    expect(left(host)).toEqual([18, 3]) // 15 s after the 3.2 s of opening, 0.2 s of which are over
    expect(left(b)).toEqual(left(host))
    rollOneAndTwo()
    host.play({ type: 'ROLL_DICE' })
    wait(SOON)
    expect([left(host)[0], left(b)[0]]).toEqual([null, null])
  })

  it('tells every event once on every screen, in order, and none of them again after F5', () => {
    const { host, b } = game()
    rollOneAndTwo()
    host.play({ type: 'ROLL_DICE' })
    host.game.finishMove()
    host.play({ type: 'BUY_PROPERTY', level: 1 })
    host.play({ type: 'BUY_PROPERTY' }) // refused, so there is nothing to tell
    wait(SOON)
    const told = (tab: Tab) => tab.view.news.map(({ event }) => event.kind)
    expect([told(host), told(b)]).toEqual([['START', 'ROLL', 'BUY'], ['START', 'ROLL', 'BUY']])
    const ids = b.view.news.map(({ id }) => id)
    expect(ids).toEqual([...new Set(ids)].sort((x, y) => x - y))
    const [start, roll] = host.view.news
    expect(roll.showAt - start.showAt).toBe(SOON + DICE_MS)

    b.reload()
    wait(SOON)
    expect([b.view.status, told(b)]).toEqual(['ONLINE', []])
    host.play({ type: 'END_TURN' })
    b.play({ type: 'ROLL_DICE' })
    wait(SOON)
    expect(told(b)).toEqual(['ROLL'])
  })

  it('delivers chat and short-lived emotes', () => {
    const { host, b } = game()
    b.game.sendChat('Trả tiền đi!')
    b.game.sendEmote('🤑')
    host.game.sendChat('Từ từ đã')
    wait(SOON)
    for (const tab of [host, b]) {
      expect(tab.view.chat.map((line) => `${line.name}: ${line.text}`).sort()).toEqual(['An: Từ từ đã', 'Bình: Trả tiền đi!'])
      expect(tab.view.emotes).toMatchObject([{ playerId: b.view.myId, emote: '🤑' }])
    }
    wait(3000)
    expect(b.view.emotes).toEqual([])
  })

  it('measures the way to the host', () => {
    const { b } = game()
    wait(4000)
    expect(b.view.pingMs).toBe(40)
  })
})

describe('coming back', () => {
  it('puts a guest who reloads into the same seat', () => {
    const { host, b } = game()
    const { myId } = b.view
    b.play({ type: 'END_TURN' })
    wait(SOON)
    b.close()
    wait(SOON)
    expect(host.view.presence[myId!]).toBe('OFFLINE')
    b.reload()
    expect(b.view).toMatchObject({ status: 'RECONNECTING', state: null })
    wait(SOON)
    expect(b.view).toMatchObject({ status: 'ONLINE', myId })
    expect(host.view.presence[myId!]).toBe('ONLINE')
    expect(b.play({ type: 'ROLL_DICE' })).toBe(true) // the move counter started over, too
    wait(SOON)
    expect(b.view).toMatchObject({ isBusy: false, notice: 'Chưa tới lượt bạn.' })
  })

  it('comes back as itself when another tab of the same browser joined under another name', () => {
    const { host, code } = hostRoom()
    const b = new Tab(host.local)
    b.track(() => b.game.joinRoom(code, BINH))
    wait(SOON)
    host.reload()
    expect(host.view.profile).toEqual(AN)
    // A tab that is new to the game starts from whatever this browser used last.
    expect(new Tab(host.local).view.profile).toEqual(BINH)
  })

  it('lets the host reload while the guests find their way back by themselves', () => {
    const { host, b, code } = game()
    host.play({ type: 'ROLL_DICE' })
    wait(SOON)
    const { state, myId } = host.view
    host.close()
    wait(500)
    expect(b.view).toMatchObject({ status: 'RECONNECTING', presence: { [myId!]: 'OFFLINE' } })
    host.reload()
    expect(host.view).toMatchObject({ status: 'RECONNECTING', roomCode: code, state: null })
    wait(SOON)
    expect(host.view).toMatchObject({ status: 'ONLINE', roomCode: code, myId, isHost: true, state })
    wait(4000)
    expect([host.view.status, b.view.status]).toEqual(['ONLINE', 'ONLINE'])
    expect(b.view.state).toEqual(host.view.state)
    for (const tab of [host, b]) expect(tab.view.presence).toEqual({ [myId!]: 'ONLINE', [b.view.myId!]: 'ONLINE' })
  })

  it('waits for its old code when the server still holds on to it', () => {
    const { host, b, code } = game()
    const ghost = server.peers.get(`cotyphuvn-${code}`)!
    host.close()
    server.peers.set(ghost.id, ghost)
    host.reload()
    wait(5000)
    expect([host.view.status, host.view.roomCode]).toEqual(['RECONNECTING', code])
    server.peers.delete(ghost.id)
    wait(6000) // the host asks for its code every 2 s, and Bình calls every 3 s
    expect([host.view.status, host.view.roomCode, b.view.status]).toEqual(['ONLINE', code, 'ONLINE'])
  })

  it('notices a connection that died without a word, and replaces it', () => {
    const { host, b } = game()
    host.play({ type: 'ROLL_DICE' })
    wait(SOON)
    const [conn] = b.peer.connections
    conn.isDead = conn.other.isDead = true
    b.play({ type: 'ROLL_DICE' })
    expect(b.view.isBusy).toBe(true)
    wait(9000)
    expect(b.view.status).toBe('ONLINE')
    wait(4000)
    expect(b.view).toMatchObject({ status: 'RECONNECTING', isBusy: false })
    expect(host.view.presence[b.view.myId!]).toBe('OFFLINE')
    wait(3000)
    expect(b.view).toMatchObject({ status: 'ONLINE', isBusy: false })
    expect(host.view.presence[b.view.myId!]).toBe('ONLINE')
  })

  it('does not take its own sleep for the silence of others', () => {
    const { host, b } = game()
    const seen = new Set<string>()
    for (const { game: { subscribe, getView } } of [host, b]) {
      subscribe(() => seen.add(getView().status + getView().presence[b.view.myId!]))
    }
    wait(1000)
    vi.setSystemTime(Date.now() + 120_000)
    wait(9000)
    expect([...seen]).toEqual(['ONLINEONLINE'])
  })

  it('finds out soon after waking up that the connection is gone', () => {
    const { b } = game()
    wait(1000)
    const [conn] = b.peer.connections
    conn.isDead = conn.other.isDead = true
    vi.setSystemTime(Date.now() + 120_000)
    wait(6000)
    expect(b.view.status).toBe('RECONNECTING')
    wait(3000)
    expect(b.view.status).toBe('ONLINE')
  })

  it('keeps the players together while the PeerJS server is down', () => {
    const { host, b, code } = game()
    const peer = server.peers.get(`cotyphuvn-${code}`)!
    server.isUp = false
    peer.fail('network', 'Lost connection to server.')
    b.peer.fail('network', 'Lost connection to server.')
    expect([host.view.status, b.view.status]).toEqual(['RECONNECTING', 'ONLINE'])
    expect(host.view.trouble).toBe(LOST)
    host.play({ type: 'ROLL_DICE' })
    wait(9000)
    expect(b.view.state).toEqual(host.view.state)
    server.isUp = true
    wait(6000)
    expect(host.view.status).toBe('ONLINE')
    expect(server.peers.get(peer.id)).toBe(peer)
    expect(b.view.state).toEqual(host.view.state)
    const { myId } = b.view
    expect(b.reload().view.status).toBe('RECONNECTING')
    wait(SOON)
    expect(b.view).toMatchObject({ status: 'ONLINE', myId, state: host.view.state })
  })

  it('holds on to a room that friends know when the PeerJS server falls silent, even through F5', () => {
    const { host, b, code } = game()
    const peer = server.peers.get(`cotyphuvn-${code}`)!
    server.isSilent = true
    peer.fail('network', 'Lost connection to server.')
    wait(9_900) // the next attempt comes after 2 s and gets 8 s
    expect(host.view).toMatchObject({ status: 'RECONNECTING', trouble: LOST })
    wait(200)
    expect(host.view).toMatchObject({ status: 'RECONNECTING', trouble: SILENT })
    rollOneAndTwo()
    host.play({ type: 'ROLL_DICE' })
    wait(SOON)
    expect(b.view).toMatchObject({ status: 'ONLINE', state: host.view.state })

    host.reload()
    b.reload()
    wait(8_100)
    for (const tab of [host, b]) {
      expect(tab.view).toMatchObject({ status: 'RECONNECTING', roomCode: code, state: null, trouble: SILENT })
    }
    server.isSilent = false
    wait(12_000)
    expect([host.view.status, b.view.status]).toEqual(['ONLINE', 'ONLINE'])
    expect(b.view.state).toEqual(host.view.state)
  })

  it('goes easy on a PeerJS server that turns us away, and is quick again afterwards', () => {
    const { host, b, code } = game()
    const loseServer = () => {
      server.isUp = false
      server.peers.get(`cotyphuvn-${code}`)!.fail('network', 'Lost connection to server.')
    }
    loseServer()
    b.reload()
    server.requests = 0
    wait(70_000)
    expect([host.view.status, b.view.status]).toEqual(['RECONNECTING', 'RECONNECTING'])
    expect(server.requests).toBeLessThan(20) // from the two of them together
    server.isUp = true
    wait(12_000)
    expect([host.view.status, b.view.status]).toEqual(['ONLINE', 'ONLINE'])

    loseServer()
    wait(3000) // the first attempt, after 2 s, comes too early
    server.isUp = true
    wait(3100)
    expect(host.view.status).toBe('ONLINE')
    server.requests = 0
    wait(60_000)
    expect(server.requests).toBe(0) // and it stays connected
  })

  it('gives the seat to the newest tab without the two fighting over it', () => {
    const { host, b, code } = game()
    const { myId } = b.view
    const copy = new Tab(b.local, b.session).open(code)
    wait(SOON)
    expect(copy.view).toMatchObject({ status: 'ONLINE', myId })
    expect(b.view).toMatchObject({ status: 'IDLE', notice: 'Bạn vừa mở phòng này ở một tab khác.' })
    wait(30_000)
    expect([copy.view.status, b.view.status]).toEqual(['ONLINE', 'IDLE'])
    expect(host.view.presence[copy.view.myId!]).toBe('ONLINE')
  })

  it('never runs the same room twice when the host duplicates the tab', () => {
    const { host, b, code } = game()
    const saved = () => host.local.getItem(`cotyphuvn:room:${code}`)
    const before = saved()
    // The browser copies sessionStorage as well, so the new tab believes that it is the host.
    const session = storage()
    session.setItem('cotyphuvn:session', host.session.getItem('cotyphuvn:session')!)
    const copy = new Tab(host.local, session).open(code)
    wait(14_000) // a little later, the clock would play for the host
    expect(copy.view).toMatchObject({ status: 'RECONNECTING', roomCode: code, state: null })
    expect(saved()).toBe(before)

    rollOneAndTwo()
    host.play({ type: 'ROLL_DICE' })
    host.game.finishMove()
    wait(5000)
    const { state } = host.view
    expect(state).toMatchObject({ phase: 'ACTION', choice: 'BUY' })
    expect(b.view.state).toEqual(state)

    // Once the original is gone, the copy carries on from where it stopped.
    host.close()
    wait(20_000)
    expect([copy.view.status, b.view.status]).toEqual(['ONLINE', 'ONLINE'])
    expect(copy.view.state).toEqual(state)
    expect(b.view.state).toEqual(state)
  })

  it('follows an invite to another room instead of going back to the old one', () => {
    const { b } = game()
    const other = hostRoom('Dũng')
    b.close()
    b.game = new MultiplayerGame(b.session, b.local)
    b.open(other.code)
    wait(SOON)
    expect(b.view.state!.players.map((p) => p.name)).toEqual(['Dũng', 'Bình'])
  })

  it('goes home when the host has lost the room', () => {
    const { host, code } = game()
    host.local.removeItem(`cotyphuvn:room:${code}`)
    host.reload()
    wait(SOON)
    expect(host.view).toMatchObject({ status: 'IDLE', isHost: false, state: null })
    expect(host.view.notice).toMatch(new RegExp(`dữ liệu của phòng ${code}`))
  })
})

describe('clocks through F5', () => {
  const left = (time: number | null) => Math.round((time! - Date.now()) / 100) / 10

  it('go on where they were, on every screen', () => {
    const { host, b } = game()
    rollOneAndTwo()
    host.play({ type: 'ROLL_DICE' })
    host.game.finishMove()
    wait(8000)
    const [turn, match] = [left(host.view.turnEndsAt), -left(host.view.matchStartedAt)]
    expect(turn).toBe(12)
    host.reload()
    wait(4000) // the time that it takes to come back does not count, and gives nothing back either
    expect(host.view.state).toMatchObject({ phase: 'ACTION', choice: 'BUY' })
    for (const tab of [host, b]) {
      expect(left(tab.view.turnEndsAt)).toBeCloseTo(turn - 4, 0)
      expect(-left(tab.view.matchStartedAt)).toBeCloseTo(match + 4, 0)
    }
    b.reload()
    wait(SOON)
    expect(left(b.view.turnEndsAt)).toBe(left(host.view.turnEndsAt))
  })

  it('stand still on the screens of guests while the host is away', () => {
    const { host, b } = game()
    wait(5000)
    host.close()
    wait(1000)
    const { clocksStoppedAt, turnEndsAt, hostLostAt } = b.view
    expect(Date.now() - clocksStoppedAt!).toBeGreaterThan(900)
    wait(5000)
    expect(b.view).toMatchObject({ status: 'RECONNECTING', clocksStoppedAt, turnEndsAt, hostLostAt })
    host.reload()
    wait(4000)
    expect(b.view).toMatchObject({ status: 'ONLINE', clocksStoppedAt: null, hostLostAt: null })
  })
})

describe('when the host does not come back', () => {
  const SEAT_OF = 'cotyphuvn-'

  /** An (host), Bình and Chi, a few moves into the game. */
  function three() {
    const { host, code } = hostRoom()
    const [b, c] = [guest(code), guest(code, 'Chi')]
    host.play({ type: 'START_GAME' })
    rollOneAndTwo()
    host.play({ type: 'ROLL_DICE' })
    host.game.finishMove()
    host.play({ type: 'BUY_PROPERTY' })
    wait(SOON)
    return { host, b, c, code, a: host.view.myId! }
  }

  it('the next guest carries on with the same game, and the others follow', () => {
    const { host, b, c, a } = three()
    const { state, story, matchStartedAt } = b.view
    const before = Date.now() - matchStartedAt!
    host.close()
    wait(29_000)
    expect([b.view, c.view]).toMatchObject([{ status: 'RECONNECTING', isHost: false }, { status: 'RECONNECTING', isHost: false }])
    wait(12_000)
    expect(b.view).toMatchObject({ status: 'ONLINE', isHost: true, hostLostAt: null })
    expect(c.view).toMatchObject({ status: 'ONLINE', isHost: false, myId: c.view.myId })
    for (const tab of [b, c]) {
      expect(tab.view.state).toMatchObject({ hostId: b.view.myId, players: state!.players, properties: state!.properties, turn: 1, phase: 'END_TURN' })
      expect(tab.view.story).toEqual(story)
      expect(tab.view.presence[a]).toBe('OFFLINE')
      expect(Date.now() - tab.view.matchStartedAt!).toBeLessThan(before + 12_000)
      expect(tab.view.notice).toMatch(/chủ phòng/i)
    }
    wait(20_000)
    expect(c.view.presence[a]).toBe('STAND_IN') // a bot plays for whoever is gone
  })

  it('there is never a second host: the old one comes back as a guest, into the same seat', () => {
    const { host, b, c, a, code } = three()
    host.close()
    wait(45_000)
    expect(b.view.isHost).toBe(true)
    const { state } = b.view
    host.reload()
    wait(4000)
    expect(host.view).toMatchObject({ status: 'ONLINE', isHost: false, myId: a, notice: expect.stringMatching(/Bình đã thay bạn làm chủ phòng/) })
    expect([b, c].map((tab) => tab.view.isHost)).toEqual([true, false])
    expect(host.view.state).toEqual(b.view.state)
    expect(host.view.state!.turn).toBeGreaterThanOrEqual(state!.turn)
    expect(host.local.getItem(`cotyphuvn:room:${code}`)).toBeNull() // or it would open the room again some day
    host.reload()
    wait(4000)
    expect(host.view).toMatchObject({ status: 'ONLINE', isHost: false })
  })

  it('an old host who was only out of reach steps down as soon as it hears of the new one', () => {
    const { host, b, code } = game()
    const peer = server.peers.get(SEAT_OF + code)!
    // An loses the network: the server forgets the code, and Bình no longer hears a word.
    server.isUp = false
    peer.fail('network', 'Lost connection to server.')
    for (const connection of peer.connections) connection.close()
    server.isUp = true
    peer.reconnect = () => peer.emit('disconnected') // still without a network
    b.peer.connections.forEach((connection) => connection.close())
    wait(45_000)
    expect([host.view.isHost, b.view.isHost]).toEqual([true, true])
    delete (peer as Partial<FakePeer>).reconnect
    wait(40_000)
    expect([host.view.status, host.view.isHost, b.view.isHost]).toEqual(['ONLINE', false, true])
    expect(host.view.state).toEqual(b.view.state)
  })

  it('a guest who has lost touch alone does not start a game of their own', () => {
    const { host, b, c, code } = three()
    // The server has lost the host, but Chi still plays with An. Only Bình is cut off.
    const peer = server.peers.get(SEAT_OF + code)!
    peer.fail('network', 'Lost connection to server.')
    peer.reconnect = () => peer.emit('disconnected')
    b.peer.connections.forEach((connection) => connection.close())
    wait(60_000)
    expect(b.view).toMatchObject({ status: 'RECONNECTING', isHost: false })
    expect(c.view).toMatchObject({ status: 'ONLINE', state: { hostId: host.view.myId } })
    delete (peer as Partial<FakePeer>).reconnect
    wait(60_000)
    expect([host.view.status, b.view.status, b.view.isHost]).toEqual(['ONLINE', 'ONLINE', false])
    expect(b.view.state).toEqual(host.view.state)
  })

  it('a host with an old copy of the game gives way to whoever has played on', () => {
    const { host, b, c, code } = three()
    const old = host.local.getItem(`cotyphuvn:room:${code}`)!
    host.close()
    wait(45_000)
    expect([b.view.isHost, c.view.status]).toEqual([true, 'ONLINE'])
    b.close()
    wait(500)
    host.local.setItem(`cotyphuvn:room:${code}`, old)
    host.reload()
    wait(6000)
    expect(host.view).toMatchObject({ status: 'RECONNECTING', isHost: false, state: null })
    b.reload()
    wait(20_000)
    expect([host, b, c].map((tab) => [tab.view.status, tab.view.isHost])).toEqual([['ONLINE', false], ['ONLINE', true], ['ONLINE', false]])
    expect(host.view.state).toEqual(b.view.state)
  })

  it('can be decided by hand, or put off', () => {
    const { host, b } = game()
    host.close()
    wait(3000)
    b.game.takeOver()
    b.game.takeOver()
    expect(b.view.isTakingOver).toBe(true)
    wait(SOON)
    expect(b.view).toMatchObject({ status: 'ONLINE', isHost: true, isTakingOver: false })

    const other = game()
    other.host.close()
    wait(25_000)
    other.b.game.retry()
    wait(25_000)
    expect(other.b.view).toMatchObject({ status: 'RECONNECTING', isHost: false })
    other.b.game.leaveRoom()
    wait(2000)
    expect(other.b.view.status).toBe('IDLE')
  })

  it('there is nothing to carry on with in the lobby', () => {
    const { host, code } = hostRoom()
    const b = guest(code)
    host.close()
    wait(60_000)
    b.game.takeOver()
    expect(b.view).toMatchObject({ status: 'RECONNECTING', isTakingOver: false, isHost: false })
  })
})

describe('a tab that was closed by accident', () => {
  it('leaves an offline game behind, to be continued with the clocks as they were', () => {
    const tab = new Tab().open()
    tab.game.playOffline(AN)
    expect(new Tab(tab.local).view.saved).toBeNull() // nothing has begun yet
    tab.play({ type: 'START_GAME' })
    wait(8200)
    tab.close()
    const { state } = tab.view
    wait(3_600_000)
    const next = new Tab(tab.local).open()
    expect(next.view).toMatchObject({ status: 'IDLE', saved: { roomCode: null } })
    next.game.resumeSaved()
    expect(next.view).toMatchObject({ status: 'OFFLINE', isHost: true, state })
    expect(Math.round((next.view.turnEndsAt! - Date.now()) / 1000)).toBe(10)
    next.game.leaveRoom()
    expect(next.view).toMatchObject({ status: 'IDLE', saved: null })
  })

  it('leaves the way back into a room, for guests and hosts', () => {
    const { host, b, code } = game()
    const { myId } = b.view
    b.close()
    wait(500)
    const again = new Tab(b.local).open()
    expect(again.view.saved).toMatchObject({ roomCode: code })
    again.track(() => again.game.resumeSaved())
    wait(SOON)
    expect(again.view).toMatchObject({ status: 'ONLINE', myId, state: host.view.state })

    host.close()
    const back = new Tab(host.local).open()
    back.track(() => back.game.resumeSaved())
    wait(4000)
    expect([back.view.status, back.view.isHost, again.view.status]).toEqual(['ONLINE', true, 'ONLINE'])
    back.game.leaveRoom()
    wait(SOON)
    expect([back.view.saved, again.view.saved]).toEqual([null, null])
  })

  it('does not offer what cannot be continued', () => {
    const room = { version: 3, state: {} }
    for (const junk of ['7', '{}', '{"session":{}}', JSON.stringify({ session: { roomCode: null }, savedAt: Date.now(), room })]) {
      const local = storage()
      local.setItem('cotyphuvn:resume', junk)
      expect(new Tab(local).view.saved, junk).toBeNull()
    }
    const tab = new Tab().open()
    tab.game.playOffline(AN)
    tab.play({ type: 'START_GAME' })
    tab.close()
    const saved = JSON.parse(tab.session.getItem('cotyphuvn:offline')!)
    tab.session.setItem('cotyphuvn:offline', JSON.stringify({ ...saved, version: 3 }))
    tab.reload()
    expect(tab.view).toMatchObject({ status: 'IDLE', notice: expect.stringMatching(/phiên bản cũ/) })
  })
})

describe('the result', () => {
  /** Bình owns what it takes to win, and lands on the last street. */
  function decided(change: object = {}) {
    const { host, b, code } = game()
    host.close()
    b.close()
    const key = `cotyphuvn:room:${code}`
    const saved = JSON.parse(host.local.getItem(key)!)
    const [, { id }] = saved.state.players
    for (const tile of [1, 37, 39, 6, 8, 9]) saved.state.properties[tile].ownerId = id
    Object.assign(saved.state, { currentPlayerIndex: 1, ...change })
    host.local.setItem(key, JSON.stringify(saved))
    host.reload()
    wait(SOON)
    b.reload()
    wait(SOON)
    rollOneAndTwo()
    b.play({ type: 'ROLL_DICE' })
    wait(SOON)
    b.game.finishMove()
    wait(SOON)
    b.play({ type: 'BUY_PROPERTY' })
    wait(SOON)
    expect(b.view.state).toMatchObject({ phase: 'GAME_OVER', winnerId: id, endReason: 'TRIPLE_MONOPOLY' })
    return { host, b }
  }

  it('is counted once on each computer, however often it arrives', () => {
    const { host, b } = decided()
    expect([host.view.stats, b.view.stats]).toEqual([{ played: 1, won: 0 }, { played: 1, won: 1 }])
    b.reload()
    wait(SOON)
    expect(b.view).toMatchObject({ status: 'ONLINE', stats: { played: 1, won: 1 } })
    b.game.leaveRoom()
    expect(b.view.stats).toEqual({ played: 1, won: 1 })
    expect(new Tab(b.local).view.stats).toEqual({ played: 1, won: 1 })
  })

  it('counts every match in the same room', () => {
    const { host, b } = decided()
    host.game.rematch()
    wait(SOON)
    for (const tab of [host, b]) {
      expect(tab.view).toMatchObject({ status: 'ONLINE', state: { phase: 'LOBBY' }, news: [], story: { entries: [] } })
    }
    host.game.setRules({ ...ALL_RULES, matchDurationSec: 900 })
    host.play({ type: 'START_GAME' })
    wait(SOON)
    expect(b.view.news.map(({ event }) => event.kind)).toEqual(['START'])
    host.game.admin.act({ type: 'ADMIN_FORCE_BANKRUPT', playerId: host.view.myId!, silent: true })
    wait(SOON)
    expect(b.view).toMatchObject({ state: { phase: 'GAME_OVER', isTampered: true }, stats: { played: 1, won: 1 } })
    host.game.rematch()
    wait(SOON)
    host.play({ type: 'START_GAME' })
    wait(20 * 60_000)
    expect([b.view.state!.phase, b.view.stats.played, host.view.stats.played]).toEqual(['GAME_OVER', 2, 2])
  })

  it('is no dead end for guests when the host reloads the page and wants another match', () => {
    const { host, b } = decided()
    host.reload()
    wait(5000)
    host.game.rematch()
    wait(SOON)
    expect(b.view).toMatchObject({ status: 'ONLINE', state: { phase: 'LOBBY' } })
  })

  it('does not count, on any computer, once the host has had a hand in it', () => {
    const { host, b } = decided({ isTampered: true })
    expect([host.view.stats, b.view.stats]).toEqual([{ played: 0, won: 0 }, { played: 0, won: 0 }])
  })

  it('stays forgotten once the counter has been set back, though it is still on the screen', () => {
    const { b } = decided()
    b.game.resetStats()
    expect(b.view.stats).toEqual({ played: 0, won: 0 })
    b.reload()
    wait(SOON)
    expect(b.view).toMatchObject({ state: { phase: 'GAME_OVER' }, stats: { played: 0, won: 0 } })
  })

  it('stays in front of the others when the host leaves, or just vanishes', () => {
    for (const leave of [(host: Tab) => host.game.leaveRoom(), (host: Tab) => host.close()]) {
      const { host, b } = decided()
      const { state } = b.view
      leave(host)
      wait(30_000)
      expect(b.view).toMatchObject({ status: 'ONLINE', state, notice: null, trouble: null })
      b.game.leaveRoom()
      wait(2000)
      expect(b.view).toMatchObject({ status: 'IDLE', state: null })
      expect(vi.getTimerCount()).toBe(0)
    }
  })

  it('survives a counter that somebody has tampered with', () => {
    for (const junk of ['7', '{"played":-1,"won":"9"}', '{"played":2,"won":5}', 'null', '[]']) {
      const local = storage()
      local.setItem('cotyphuvn:stats', junk)
      const { played, won } = new Tab(local).view.stats
      expect([played >= won, Number.isInteger(played), won >= 0], junk).toEqual([true, true, true])
    }
  })
})

describe('leaving', () => {
  it('closes the room for everyone when the host leaves, for good', () => {
    const { host, b, code } = game()
    host.game.leaveRoom()
    expect(host.view).toMatchObject({ status: 'IDLE', state: null, notice: null })
    wait(SOON)
    expect(b.view).toMatchObject({ status: 'IDLE', state: null, notice: 'Chủ phòng đã đóng phòng.' })
    wait(5000)
    expect(server.peers.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(host.local.getItem(`cotyphuvn:room:${code}`)).toBeNull()
    expect([host, b].map((tab) => tab.session.getItem('cotyphuvn:session'))).toEqual([null, null])
  })

  it('frees the seat at once when a guest leaves the lobby', () => {
    const { host, code } = hostRoom()
    const b = guest(code)
    expect(host.view.state!.players).toHaveLength(2)
    b.game.leaveRoom()
    wait(SOON)
    expect(host.view.state!.players).toHaveLength(1)
    expect(b.view.status).toBe('IDLE')
  })

  it('forgets rooms abandoned long ago, but not the one still running in another tab', () => {
    const { host, code } = hostRoom()
    const save = (savedAt: number) => JSON.stringify({ savedAt })
    host.local.setItem('cotyphuvn:room:OLDD', save(Date.now() - 90_000_000))
    host.local.setItem('cotyphuvn:room:JUNK', 'not json')
    host.local.setItem('something-else', 'x')
    const second = new Tab(host.local).open()
    second.track(() => second.game.createRoom(AN))
    wait(SOON)
    const keys = Array.from({ length: host.local.length }, (_, i) => host.local.key(i))
    expect(keys).toEqual(expect.arrayContaining([`cotyphuvn:room:${code}`, 'something-else']))
    expect(keys).not.toEqual(expect.arrayContaining(['cotyphuvn:room:OLDD']))
    expect(keys).not.toEqual(expect.arrayContaining(['cotyphuvn:room:JUNK']))
  })
})

describe('offline, against bots', () => {
  function offline() {
    const tab = new Tab().open()
    tab.game.playOffline(AN)
    return tab
  }
  const keysOf = (storage: Storage) => Array.from({ length: storage.length }, (_, i) => storage.key(i))

  it('plays a whole game without ever asking PeerJS for anything', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRng(11))
    const tab = offline()
    expect(tab.view).toMatchObject({ status: 'OFFLINE', isHost: true, roomCode: null, notice: null })
    expect(tab.view.state!.players.map((p) => p.name)).toEqual(['An', 'Hổ Báo', 'Cò Đất', 'Chắc Cốp'])
    tab.game.setRules(ALL_RULES)
    tab.game.removeSeat(tab.view.state!.players[3].id)
    tab.play({ type: 'START_GAME' })
    expect(tab.view.state).toMatchObject({ phase: 'ROLL', rules: { speedMode: true } })
    expect(tab.view.state!.players).toHaveLength(3)

    const pick = seededRng(12)
    for (let i = 0; i < 6000 && tab.view.state!.phase !== 'GAME_OVER'; i++) {
      const moves = legalMoves(tab)
      if (moves.length > 0 && pick() < 0.7) tab.play(moves[Math.floor(pick() * moves.length)])
      tab.game.finishMove()
      wait(1000)
    }
    expect(tab.view).toMatchObject({ status: 'OFFLINE', state: { phase: 'GAME_OVER' } })
    expect(FakePeer.all).toEqual([])
    expect(keysOf(tab.local)).toEqual(['cotyphuvn:profile', 'cotyphuvn:stats'])
  })

  it('goes on after F5, and on its own in a duplicated tab', () => {
    const tab = offline()
    tab.play({ type: 'START_GAME' })
    rollOneAndTwo()
    tab.play({ type: 'ROLL_DICE' })
    const { state } = tab.view
    expect(state!.phase).toBe('MOVING')
    tab.reload()
    expect(tab.view).toMatchObject({ status: 'OFFLINE', isHost: true, state })

    const session = storage()
    for (const key of keysOf(tab.session)) session.setItem(key!, tab.session.getItem(key!)!)
    const copy = new Tab(tab.local, session).open()
    expect(copy.view).toMatchObject({ status: 'OFFLINE', state })
    copy.close()
    tab.game.finishMove()
    expect(copy.view.state).toEqual(state)
    const landed = { phase: 'ACTION', choice: 'BUY' }
    expect(tab.view.state).toMatchObject(landed)
    expect(tab.reload().view.state).toMatchObject(landed)
    expect(FakePeer.all).toEqual([])
  })

  it('waits while its tab is hidden, which a room full of people cannot', () => {
    const tab = offline()
    tab.play({ type: 'START_GAME' })
    tab.game.setHidden(true)
    const { state } = tab.view
    wait(3_600_000)
    expect(tab.view.state).toEqual(state)
    tab.game.setHidden(false)
    wait(30_000)
    expect(tab.view.state).not.toEqual(state) // the clock has rolled

    const { host } = game()
    host.game.setHidden(true)
    const { rev } = host.view
    wait(30_000)
    expect(host.view.rev).toBeGreaterThan(rev)
  })

  it('does not go on with a game that was saved under older rules', () => {
    const tab = offline()
    tab.play({ type: 'START_GAME' })
    const saved = JSON.parse(tab.session.getItem('cotyphuvn:offline')!)
    tab.close()
    tab.session.setItem('cotyphuvn:offline', JSON.stringify({ ...saved, version: undefined }))
    tab.reload()
    expect(tab.view).toMatchObject({ status: 'IDLE', state: null, notice: 'Không còn dữ liệu của ván này trên máy này.' })
  })

  it('is over for good when the player leaves', () => {
    const tab = offline()
    tab.play({ type: 'START_GAME' })
    tab.game.playOffline(AN) // never puts a second game on top of the first
    expect(tab.view.state!.phase).toBe('ROLL')
    tab.game.leaveRoom()
    expect(tab.view).toMatchObject({ status: 'IDLE', state: null, notice: null })
    wait(5000)
    expect(vi.getTimerCount()).toBe(0)
    expect(keysOf(tab.session)).toEqual(['cotyphuvn:profile'])
    expect(tab.reload().view.status).toBe('IDLE')
  })

  it('is there for whoever cannot open a room', () => {
    server.isUp = false
    const tab = new Tab().open()
    tab.game.createRoom(AN)
    wait(SOON)
    expect(tab.view.notice).toMatch(/chơi offline với máy/)
    tab.game.playOffline(AN)
    expect(tab.view).toMatchObject({ status: 'OFFLINE', notice: null })
    wait(5000)
    expect(tab.view.status).toBe('OFFLINE')
  })

  it('makes way for an invite', () => {
    const { code } = hostRoom('Dũng')
    const tab = offline()
    tab.close()
    tab.game = new MultiplayerGame(tab.session, tab.local)
    tab.open(code)
    wait(SOON)
    expect(tab.view).toMatchObject({ status: 'ONLINE', isHost: false, roomCode: code })
  })
})

describe('storage', () => {
  it('remembers name, token and dice, and works when nothing can be stored', () => {
    const { host } = hostRoom('  Nguyễn   Hoàng Đệ Nhất Phú Hộ ')
    expect(new Tab(host.local).view.profile).toEqual({ ...AN, name: 'Nguyễn Hoàng Đệ' })

    const blocked = storage()
    blocked.setItem = blocked.getItem = () => {
      throw new Error('blocked')
    }
    const tab = new Tab(blocked, blocked).open()
    tab.track(() => tab.game.createRoom({ ...AN, token: 'DRAGON' }))
    wait(SOON)
    expect(tab.view).toMatchObject({ status: 'ONLINE', profile: { name: 'An', token: 'DRAGON' } })
  })

  it('takes changes at home, to be seen by everybody in the next room', () => {
    const tab = new Tab().open()
    tab.game.updateProfile({ ...AN, dice: 'WOOD' })
    expect(tab.view).toMatchObject({ status: 'IDLE', profile: { ...AN, dice: 'WOOD' } })
    tab.reload()
    tab.track(() => tab.game.createRoom(tab.view.profile))
    wait(SOON)
    expect(tab.view.state!.players[0]).toMatchObject({ ...AN, dice: 'WOOD' })
  })
})

function legalMoves(tab: Tab): Move[] {
  const { state, myId } = tab.view
  if (!state || !myId) return []
  const others = state.players.filter((p) => p.id !== myId)
  const none = { cash: 0, tiles: [], jailCards: 0 }
  const moves: Move[] = [
    { type: 'ROLL_DICE' },
    { type: 'BUY_PROPERTY' },
    { type: 'BUY_PROPERTY', level: 2 },
    { type: 'DECLINE_BUY' },
    { type: 'SKIP_UPGRADE' },
    { type: 'BUYOUT_PROPERTY' },
    { type: 'DECLINE_BUYOUT' },
    { type: 'PLACE_BID', amount: (state.auction?.highestBid ?? 0) + 100 },
    { type: 'PASS_BID' },
    { type: 'PAY_JAIL_FINE' },
    { type: 'USE_JAIL_CARD' },
    { type: 'DECLARE_BANKRUPTCY' },
    { type: 'END_TURN' },
    { type: 'RESPOND_TRADE', tradeId: state.trade?.id ?? '', accept: true },
    { type: 'RESPOND_TRADE', tradeId: state.trade?.id ?? '', accept: false },
    ...others.map(({ id }): Move => ({ type: 'PROPOSE_TRADE', toId: id, give: { ...none, cash: 100 }, receive: none })),
    ...OWNABLE_TILES.flatMap((tile): Move[] => [
      { type: 'BUILD_HOUSE', tile },
      { type: 'SELL_HOUSE', tile },
      { type: 'MORTGAGE', tile },
      { type: 'UNMORTGAGE', tile },
      { type: 'APPLY_FESTIVAL', tile },
      { type: 'APPLY_BLACKOUT', tile },
    ]),
  ]
  return moves.filter((move) => !getActionError(state, { ...move, playerId: myId } as GameAction))
}
