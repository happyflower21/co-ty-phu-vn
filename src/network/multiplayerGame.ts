import { activePlayerId } from '../engine/reducer'
import type { AdminAction, BotPersonality, GameEvent, GameState, HouseRules } from '../engine/types'
import { HostRoom, newRoom, SNAPSHOT_VERSION, type RoomSnapshot } from './hostRoom'
import { isSpotlight, paceOf } from './pace'
import { dialRoom, openRoom, type Failure, type HangUp } from './peerManager'
import {
  cleanProfile,
  randomId,
  type Emote,
  type GuestMessage,
  type HostMessage,
  type Link,
  type Move,
  type Presence,
  type Profile,
  type StateSync,
} from './protocol'

/** There as long as this tab has a seat in a room or a match. */
export const SESSION_KEY = 'cotyphuvn:session'
const PROFILE_KEY = 'cotyphuvn:profile'
const ROOM_KEY = 'cotyphuvn:room:'
const OFFLINE_KEY = 'cotyphuvn:offline'
const STATS_KEY = 'cotyphuvn:stats'
const DAY_MS = 86_400_000
/** Time for a host who is only reloading the page. */
const REDIAL_MS = 2_000
/** Attempts that fail at once still start this far apart: the PeerJS server blocks whoever asks too often. */
const DIAL_EVERY_MS = 10_000
/** Lets a goodbye get through before the connections go down. */
const GOODBYE_MS = 1_000
const EMOTE_MS = 3_000
const CHAT_LINES = 50
const NEWS_LINES = 20

const FAILURES: Record<Failure, (roomCode: string) => string> = {
  NO_SERVER: () =>
    'Không nối được tới máy chủ ghép phòng, có thể vì mạng chặn hoặc máy chủ quá tải. Bạn thử lại sau vài phút, đổi mạng khác, hoặc chơi offline với máy.',
  NOT_FOUND: (roomCode) => `Không tìm thấy phòng ${roomCode}. Bạn kiểm tra lại mã và hỏi chủ phòng xem còn mở không.`,
  UNREACHABLE: () => 'Không kết nối được tới phòng. Bạn kiểm tra mạng rồi thử lại, hoặc đổi sang mạng khác.',
  UNSUPPORTED: () => 'Trình duyệt này không chơi trực tuyến được. Bạn mở bằng Chrome, Edge, Firefox hoặc Safari nhé.',
}

const explain = (failure: Failure, roomCode: string, cause?: string): string =>
  FAILURES[failure](roomCode) + (cause ? `\nMã lỗi ${cause}` : '')

/** What this tab needs to get back to its seat after a reload. Kept in sessionStorage. */
interface Session {
  /** Null for an offline game. */
  roomCode: string | null
  isHost: boolean
  /** Handed out by the host, so null until the first sync. */
  playerId: string | null
  /** Proves to the host that `playerId` is ours. */
  secret: string
}

/** Finished games on this computer. */
export interface Stats {
  played: number
  won: number
}

export interface NewsItem {
  /** Goes up by one from item to item. */
  id: number
  event: GameEvent
  /** On this computer's clock. */
  showAt: number
  /** Whether it gets a card in the middle of the screen. */
  isSpotlight: boolean
}

export interface MultiplayerView {
  /**
   * RECONNECTING, for a guest: the host is out of reach and nothing can be done meanwhile.
   * For the host: the game goes on, but nobody can find the room.
   * OFFLINE: playing against bots, without any network.
   */
  status: 'IDLE' | 'CONNECTING' | 'ONLINE' | 'RECONNECTING' | 'OFFLINE'
  /** While RECONNECTING: the latest error, in PeerJS's own words. */
  trouble: string | null
  isHost: boolean
  roomCode: string | null
  myId: string | null
  profile: Profile
  state: GameState | null
  rev: number
  presence: Record<string, Presence>
  // All on this computer's clock.
  auctionEndsAt: number | null
  /** When the host decides for whoever has to. */
  turnEndsAt: number | null
  /** When the curtain of the running game opened, or will. */
  matchStartedAt: number | null
  /** The moment at which the host has stopped all clocks. Null while they are running. */
  clocksStoppedAt: number | null
  /** Host only: whether time runs out for whoever has to decide. */
  hasTurnLimit: boolean
  /** The host has not answered the last move yet, and no other can be sent until it does. */
  isBusy: boolean
  /** Why something did not work, worded for the player. */
  notice: string | null
  /** Round trip to the host. */
  pingMs: number | null
  chat: { id: number; playerId: string; name: string; text: string }[]
  emotes: { id: number; playerId: string; emote: Emote }[]
  /** The latest events since this page was opened. */
  news: NewsItem[]
  stats: Stats
}

const HOME: Omit<MultiplayerView, 'profile' | 'stats'> = {
  status: 'IDLE',
  trouble: null,
  isHost: false,
  roomCode: null,
  myId: null,
  state: null,
  rev: 0,
  presence: {},
  auctionEndsAt: null,
  turnEndsAt: null,
  matchStartedAt: null,
  clocksStoppedAt: null,
  hasTurnLimit: true,
  isBusy: false,
  notice: null,
  pingMs: null,
  chat: [],
  emotes: [],
  news: [],
}

// Storage can be full or edited by hand. The game then simply goes on without it.
function read<T>(storage: Storage, key: string): T | null {
  try {
    return JSON.parse(storage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
function write(storage: Storage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    // Only the way back after a reload is lost.
  }
}

/**
 * One tab's side of the game, as an external store for React. Host and guests run the same code:
 * the host's own screen talks to its HostRoom through a link that never leaves the tab.
 */
export class MultiplayerGame {
  private readonly tabStorage: Storage
  private readonly browserStorage: Storage
  private readonly listeners = new Set<() => void>()
  private view: MultiplayerView

  private session: Session | null = null
  /** Towards the host. */
  private link: Link<GuestMessage> | null = null
  private room: HostRoom | null = null
  private hangUp: HangUp = () => {}
  private redialTimer?: ReturnType<typeof setTimeout>

  private lastMoveId = 0
  private pendingMoveId: number | null = null
  private lastLineId = 0

  constructor(tabStorage: Storage, browserStorage: Storage) {
    this.tabStorage = tabStorage
    this.browserStorage = browserStorage
    // This tab's own comes first: a second tab may be playing under another name.
    this.view = {
      ...HOME,
      profile: cleanProfile(read(tabStorage, PROFILE_KEY) ?? read(browserStorage, PROFILE_KEY)),
      stats: this.readStats(),
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getView = (): MultiplayerView => this.view

  // ---------- Coming and going ----------

  /** To be called once per page load: goes back to the seat this tab had, or follows an invite link. */
  resume(invitedTo: string | null): void {
    const session = read<Session>(this.tabStorage, SESSION_KEY)
    if (!session || (invitedTo && invitedTo !== session.roomCode)) {
      if (invitedTo) this.joinRoom(invitedTo, this.view.profile)
      return
    }
    this.session = session
    if (!session.roomCode) return this.takeHostSeat(null, false)
    this.set({ status: 'RECONNECTING', roomCode: session.roomCode })
    if (session.isHost) this.host(session.roomCode)
    else this.dial()
  }

  createRoom = (profile: Profile): void => {
    if (this.view.status !== 'IDLE') return
    this.saveProfile(profile)
    this.forgetOldRooms()
    this.host(null)
  }

  /** The same game as in a room, but it never leaves this tab. */
  playOffline = (profile: Profile): void => {
    if (this.view.status !== 'IDLE') return
    this.saveProfile(profile)
    this.takeHostSeat(null, true)
    for (const bot of ['AGGRESSIVE', 'TRADER', 'CAUTIOUS'] as const) this.addBot(bot)
  }

  joinRoom = (roomCode: string, profile: Profile): void => {
    if (this.view.status !== 'IDLE') return
    this.saveProfile(profile)
    this.session = { roomCode, isHost: false, playerId: null, secret: randomId() }
    this.set({ status: 'CONNECTING', roomCode, notice: null })
    this.dial()
  }

  leaveRoom = (): void => {
    if (this.room) {
      this.room.close('Chủ phòng đã đóng phòng.')
      const [storage, key] = this.slotOf(this.view.roomCode)
      storage.removeItem(key)
    } else {
      this.link?.close({ type: 'BYE' })
    }
    this.goHome(null)
  }

  /** An offline game waits for its only player to look at it again. The others go on, somebody is waiting there. */
  setHidden(isHidden: boolean): void {
    if (this.view.status === 'OFFLINE') this.room?.setPaused(isHidden)
  }

  /** The page is going away. Hanging up right now is what shows the others at once that we are gone. */
  suspend(): void {
    this.room?.stop()
    clearTimeout(this.redialTimer)
    this.hangUp()
  }

  /** `savedCode` null: a new room. */
  private host(savedCode: string | null): void {
    this.set({ status: savedCode ? 'RECONNECTING' : 'CONNECTING', isHost: true, notice: null })
    this.hangUp = openRoom(savedCode, {
      onOpen: (roomCode) => {
        // Not any earlier: only one tab can hold the code, and "Duplicate tab" would otherwise
        // have two of them run the same room and overwrite each other's snapshots.
        if (this.room) this.set({ status: 'ONLINE' })
        else this.takeHostSeat(roomCode, savedCode === null)
      },
      onOutage: (trouble) => this.set({ status: 'RECONNECTING', trouble }),
      onMessage: (link, raw) => this.room?.receive(link, raw),
      onDrop: (link) => this.room?.drop(link),
      onEnd: (failure, cause) => this.goHome(explain(failure, this.view.roomCode ?? '', cause)),
    })
  }

  /** Runs the room from here on: a new one, or the one this tab was running before a reload. */
  private takeHostSeat(roomCode: string | null, isNew: boolean): void {
    const [storage, key] = this.slotOf(roomCode)
    const snapshot = isNew ? newRoom(this.view.profile) : read<RoomSnapshot>(storage, key)
    if (snapshot?.version !== SNAPSHOT_VERSION) {
      return this.goHome(`Không còn dữ liệu của ${roomCode ? `phòng ${roomCode}` : 'ván này'} trên máy này.`)
    }
    const { secrets, state } = snapshot
    this.session = { roomCode, isHost: true, playerId: state.hostId, secret: secrets[state.hostId] }
    write(this.tabStorage, SESSION_KEY, this.session)
    this.set({ status: roomCode ? 'ONLINE' : 'OFFLINE', isHost: true, roomCode, notice: null })
    const toMyself: Link<HostMessage> = { send: (message) => this.receive(message), close: () => {} }
    const room = new HostRoom(snapshot, toMyself, (saved) => write(storage, key, saved))
    this.room = room
    this.link = { send: (message) => room.receive(toMyself, message), close: () => {} }
  }

  /** Where a room is kept. An offline one belongs to its tab alone, so that two tabs never share a game. */
  private slotOf(roomCode: string | null): [storage: Storage, key: string] {
    return roomCode ? [this.browserStorage, ROOM_KEY + roomCode] : [this.tabStorage, OFFLINE_KEY]
  }

  private dial(): void {
    const session = this.session!
    const roomCode = session.roomCode! // guests always have one
    const startedAt = Date.now()
    this.hangUp = dialRoom(roomCode, {
      onOpen: (link) => {
        this.link = link
        this.introduceMyself()
      },
      onMessage: (raw) => this.receive(raw as HostMessage),
      onPing: (pingMs) => this.set({ pingMs }),
      onEnd: (failure, cause) => {
        if (this.isOver()) return
        const redialMs = this.link ? REDIAL_MS : startedAt + DIAL_EVERY_MS - Date.now()
        this.link = null
        this.pendingMoveId = null
        // Never got in: say why. Been in before: the host may just be reloading, so keep trying.
        if (!session.playerId || failure === 'UNSUPPORTED') {
          return this.goHome(explain(failure, roomCode, cause))
        }
        // Presence is news from the host, who cannot tell us that it is the one who is gone.
        const { state, presence } = this.view
        this.set({
          status: 'RECONNECTING',
          trouble: cause ?? null,
          isBusy: false,
          pingMs: null,
          presence: state ? { ...presence, [state.hostId]: 'OFFLINE' } : presence,
        })
        this.redialTimer = setTimeout(() => this.dial(), redialMs)
      },
    })
  }

  private introduceMyself(): void {
    const { playerId, secret } = this.session!
    this.link?.send({ type: 'JOIN_REQUEST', playerId, secret, ...this.view.profile })
  }

  /** The result is in, so it stays on the screen whoever else is still there. */
  private isOver = (): boolean => this.view.state?.phase === 'GAME_OVER'

  private goHome(notice: string | null): void {
    this.room?.stop()
    clearTimeout(this.redialTimer)
    this.hangUp(GOODBYE_MS)
    this.hangUp = () => {}
    this.room = null
    this.link = null
    this.session = null
    this.pendingMoveId = null
    this.tabStorage.removeItem(SESSION_KEY)
    this.set({ ...HOME, notice })
  }

  // ---------- Playing ----------

  /** Returns false when the move was not sent, because the previous one is still waiting for its answer. */
  play = (move: Move): boolean => {
    if (!this.link || this.pendingMoveId !== null) return false
    this.pendingMoveId = ++this.lastMoveId
    this.set({ isBusy: true, notice: null })
    this.link.send({ type: 'PLAYER_ACTION', id: this.lastMoveId, move })
    return true
  }

  /** This screen has shown the whole walk. Only one of all screens at the table passes that on. */
  finishMove = (): void => {
    const { state, myId } = this.view
    if (state?.phase !== 'MOVING') return
    if (activePlayerId(state) !== myId) return this.room?.finishMove()
    // Not through `play`: nobody pressed anything, so there is nothing to wait for or to explain.
    this.link?.send({ type: 'PLAYER_ACTION', id: ++this.lastMoveId, move: { type: 'FINISH_MOVE' } })
  }

  sendChat = (text: string): void => this.link?.send({ type: 'CHAT_MSG', text })

  sendEmote = (emote: Emote): void => this.link?.send({ type: 'EMOTE', emote })

  /** Changes this player's name, token or dice, which only has an effect before the game starts. */
  updateProfile = (profile: Profile): void => {
    this.saveProfile(profile)
    if (this.session) this.introduceMyself()
  }

  // Host only. Guests have no room, so nothing happens for them.
  setRules = (rules: HouseRules): void => this.room?.setRules(rules)
  addBot = (bot: BotPersonality): void => this.room?.addBot(bot)
  removeSeat = (id: string): void => this.room?.removeSeat(id)

  /** For the dashboard. The same goes for it: a guest who opens it has nothing in their hands. */
  readonly admin = {
    /** Returns why it cannot be done, or null. */
    act: (action: AdminAction): string | null =>
      this.room ? this.room.admin(action) : 'Chỉ chủ phòng, hoặc người chơi với máy, mới chỉnh được ván đấu.',
    pauseTimers: (isStopped: boolean): void => this.room?.pauseTimers(isStopped),
    setMatchRemainingSec: (sec: number): void => this.room?.setMatchRemainingSec(sec),
    setTurnLimit: (isOn: boolean): void => {
      this.room?.setTurnLimit(isOn)
      if (this.room) this.set({ hasTurnLimit: isOn })
    },
  }

  dismissNotice = (): void => this.set({ notice: null })

  // ---------- Hearing from the host ----------

  private receive(message: HostMessage): void {
    switch (message.type) {
      case 'STATE_SYNC':
        return this.takeState(message)
      case 'CHAT_MSG': {
        const { playerId, text } = message
        const name = this.view.state?.players.find((p) => p.id === playerId)?.name ?? ''
        return this.set({
          chat: [...this.view.chat, { id: ++this.lastLineId, playerId, name, text }].slice(-CHAT_LINES),
        })
      }
      case 'EMOTE': {
        const { playerId, emote } = message
        const bubble = { id: ++this.lastLineId, playerId, emote }
        this.set({ emotes: [...this.view.emotes.filter((e) => e.playerId !== playerId), bubble] })
        setTimeout(() => this.set({ emotes: this.view.emotes.filter((e) => e !== bubble) }), EMOTE_MS)
        return
      }
      case 'BYE':
        if (!this.isOver()) this.goHome(message.reason)
        return
    }
  }

  private takeState(sync: StateSync): void {
    const { you, rev, state, action, isEdited, presence, answer } = sync
    const session = this.session!
    if (session.playerId !== you) {
      session.playerId = you
      write(this.tabStorage, SESSION_KEY, session)
    }
    const isAnswered = answer !== null && answer.id === this.pendingMoveId
    if (isAnswered) this.pendingMoveId = null
    const { status, isHost, notice, news } = this.view
    const now = Date.now()
    const { startMs } = paceOf(state.news)
    // If nobody has done anything, this is the same state once more, and its news are old.
    const latest = action || isEdited
      ? state.news.map((event, i) => ({
          id: ++this.lastLineId,
          event,
          showAt: now + startMs[i],
          isSpotlight: isSpotlight(state.news, i),
        }))
      : []
    if (state.phase === 'GAME_OVER') this.countGame(state, you)
    this.set({
      status: isHost ? status : 'ONLINE',
      myId: you,
      rev,
      state,
      presence,
      auctionEndsAt: sync.auctionMsLeft === null ? null : now + sync.auctionMsLeft,
      turnEndsAt: sync.turnRemainingSec === null ? null : now + sync.turnRemainingSec * 1000,
      matchStartedAt: sync.matchElapsedSec === null ? null : now - sync.matchElapsedSec * 1000,
      clocksStoppedAt: sync.isClockStopped ? now : null,
      isBusy: this.pendingMoveId !== null,
      notice: isAnswered ? answer.error : notice,
      news: [...news, ...latest].slice(-NEWS_LINES),
    })
  }

  /** Once per game, however often its result arrives. The host's id is new for every room. */
  private countGame({ hostId, winnerId, isTampered }: GameState, myId: string): void {
    if (isTampered) return
    if (read<{ lastGame: string }>(this.browserStorage, STATS_KEY)?.lastGame === hostId) return
    const { played, won } = this.readStats()
    const stats = { played: played + 1, won: won + (winnerId === myId ? 1 : 0) }
    write(this.browserStorage, STATS_KEY, { ...stats, lastGame: hostId })
    this.set({ stats })
  }

  /** The game that was counted last stays known, or it would count again as long as its result is on the screen. */
  resetStats = (): void => {
    const stats = { played: 0, won: 0 }
    write(this.browserStorage, STATS_KEY, { ...read<object>(this.browserStorage, STATS_KEY), ...stats })
    this.set({ stats })
  }

  private readStats(): Stats {
    const { played, won } = read<Partial<Stats>>(this.browserStorage, STATS_KEY) ?? {}
    const count = (value: unknown) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : 0)
    return { played: count(played), won: Math.min(count(won), count(played)) }
  }

  // ---------- Bookkeeping ----------

  private set(change: Partial<MultiplayerView>): void {
    this.view = { ...this.view, ...change }
    for (const listener of this.listeners) listener()
  }

  private saveProfile(profile: Profile): void {
    this.set({ profile: cleanProfile(profile) })
    for (const storage of [this.tabStorage, this.browserStorage]) write(storage, PROFILE_KEY, this.view.profile)
  }

  /** Rooms whose host closed the tab instead of leaving would otherwise pile up. */
  private forgetOldRooms(): void {
    const keys = Array.from({ length: this.browserStorage.length }, (_, i) => this.browserStorage.key(i)!)
    for (const key of keys) {
      if (!key.startsWith(ROOM_KEY)) continue
      const savedAt = read<RoomSnapshot>(this.browserStorage, key)?.savedAt ?? 0
      if (Date.now() - savedAt > DAY_MS) this.browserStorage.removeItem(key)
    }
  }
}
