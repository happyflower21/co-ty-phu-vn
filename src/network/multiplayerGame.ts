import { chronicle, NO_CHRONICLE, type Chronicle } from '../engine/chronicle'
import { activePlayerId } from '../engine/reducer'
import type { AdminAction, BotPersonality, GameEvent, GameState, HouseRules } from '../engine/types'
import { HostRoom, newRoom, SNAPSHOT_VERSION, type RoomSnapshot } from './hostRoom'
import { HOST_WAIT_MS, isSpotlight, paceOf, SKIPPING_RATE, type BotRate } from './pace'
import { dialRoom, openRoom, type Failure, type GuestEvents, type HangUp, type RoomEvents } from './peerManager'
import {
  cleanProfile,
  mayTalk,
  parseGuestMessage,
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
import { sealOf } from './seal'

/** There as long as this tab has a seat in a room or a match. */
export const SESSION_KEY = 'cotyphuvn:session'
const PROFILE_KEY = 'cotyphuvn:profile'
const ROOM_KEY = 'cotyphuvn:room:'
const OFFLINE_KEY = 'cotyphuvn:offline'
const STATS_KEY = 'cotyphuvn:stats'
/** The way back into the latest game for another tab, after the first one was closed by accident. */
const RESUME_KEY = 'cotyphuvn:resume'
const DAY_MS = 86_400_000
/** Time for a host who is only reloading the page. */
const REDIAL_MS = 2_000
/** Attempts that fail at once still start this far apart: the PeerJS server blocks whoever asks too often. */
const DIAL_EVERY_MS = 10_000
/** Between two guests who may take over from a missing host, so that they do not all try at once. */
const HEAD_START_MS = 8_000
/** For how long whoever takes over waits for the others to come along. */
const GATHER_MS = 20_000
/** Once the result is on the screen, only so many calls to a host who may merely be reloading. */
const LAST_CALLS = 3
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

interface SavedGame {
  session: Session
  savedAt: number
  /** Only for an offline game. A room is kept in a place of its own. */
  room?: RoomSnapshot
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
  /** How many times as fast as usual it is shown. */
  rate: number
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
  /** Guests only: since when they have been waiting for the host. All clocks stand still from then on. */
  hostLostAt: number | null
  /** This guest is about to carry on in place of the host. */
  isTakingOver: boolean
  /** A game that this browser could go back to. Only looked up at home. */
  saved: { roomCode: string | null; savedAt: number } | null
  isHost: boolean
  roomCode: string | null
  myId: string | null
  profile: Profile
  state: GameState | null
  rev: number
  presence: Record<string, Presence>
  /** Who is ready to start, in the lobby. */
  ready: string[]
  /** How many times as fast as usual the last move is shown. */
  rate: number
  // All on this computer's clock.
  auctionEndsAt: number | null
  /** When the host decides for whoever has to. */
  turnEndsAt: number | null
  /** When the offer on the table is taken back. */
  offerEndsAt: number | null
  /** When the curtain of the running game opened, or will. */
  matchStartedAt: number | null
  /** The moment at which the host has stopped all clocks, or has gone missing. Null while they are running. */
  clocksStoppedAt: number | null
  /** How long the match has taken, once it is over. */
  matchLengthSec: number | null
  /** Host only: whether time runs out for whoever has to decide. */
  hasTurnLimit: boolean
  /** The host has not answered the last move yet, and no other can be sent until it does. */
  isBusy: boolean
  /** Why something did not work, worded for the player. */
  notice: string | null
  /** Round trip to the host. */
  pingMs: number | null
  chat: { id: number; playerId: string; name: string; text: string; at: number }[]
  emotes: { id: number; playerId: string; emote: Emote }[]
  /** The latest events since this page was opened. */
  news: NewsItem[]
  /** The whole match, also from before this page was opened. */
  story: Chronicle
  stats: Stats
}

const HOME: Omit<MultiplayerView, 'profile' | 'stats' | 'saved'> = {
  status: 'IDLE',
  trouble: null,
  hostLostAt: null,
  isTakingOver: false,
  isHost: false,
  roomCode: null,
  myId: null,
  state: null,
  rev: 0,
  presence: {},
  ready: [],
  rate: 1,
  auctionEndsAt: null,
  turnEndsAt: null,
  offerEndsAt: null,
  matchStartedAt: null,
  clocksStoppedAt: null,
  matchLengthSec: null,
  hasTurnLimit: true,
  isBusy: false,
  notice: null,
  pingMs: null,
  chat: [],
  emotes: [],
  news: [],
  story: NO_CHRONICLE,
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

const isRunning = ({ phase }: GameState): boolean => phase !== 'LOBBY' && phase !== 'GAME_OVER'

/** What to tell a player whose game goes on with another host. */
function changeOfHost(before: GameState | null, { hostId, players }: GameState, myId: string): string | null {
  if (!before || before.hostId === hostId || !isRunning(before)) return null
  if (hostId === myId) return 'Chủ phòng cũ đã mất kết nối nên ván chạy tiếp trên máy bạn. Bạn đừng đóng trang này nhé.'
  return `${players.find((p) => p.id === hostId)?.name} đã thay làm chủ phòng, ván chơi tiếp.`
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
  /** A host's call to whoever holds the code of the room instead. */
  private search: HangUp | null = null
  /** Of the latest host that this player has heard from, or has been. */
  private term = 0
  private seals: Record<string, string> = {}
  private gameId = ''
  /** Taking over and calling the host take turns, for as long as neither works. */
  private hasJustTried = false
  private lastCalls = 0

  private lastMoveId = 0
  private pendingMoveId: number | null = null
  private lastLineId = 0
  private readonly talkedAt: number[] = []
  private botRate: BotRate = 1

  constructor(tabStorage: Storage, browserStorage: Storage) {
    this.tabStorage = tabStorage
    this.browserStorage = browserStorage
    // This tab's own comes first: a second tab may be playing under another name.
    this.view = {
      ...HOME,
      profile: cleanProfile(read(tabStorage, PROFILE_KEY) ?? read(browserStorage, PROFILE_KEY)),
      stats: this.readStats(),
      saved: this.readSaved(),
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
    if (!session.roomCode) return this.takeHostSeat(null, read(...this.slotOf(null)))
    this.set({ status: 'RECONNECTING', roomCode: session.roomCode })
    if (session.isHost) return this.host(session.roomCode)
    this.set({ hostLostAt: Date.now() })
    this.dial()
  }

  /** The same after the tab was closed, which takes the session along. */
  resumeSaved = (): void => {
    const saved = read<SavedGame>(this.browserStorage, RESUME_KEY)
    if (this.view.status !== 'IDLE' || !this.readSaved() || !saved) return
    write(this.tabStorage, SESSION_KEY, saved.session)
    if (saved.room) write(this.tabStorage, OFFLINE_KEY, saved.room)
    this.set({ notice: null })
    this.resume(null)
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
    this.takeHostSeat(null, newRoom(this.view.profile))
    for (const bot of ['AGGRESSIVE', 'TRADER', 'CAUTIOUS'] as const) this.addBot(bot)
  }

  joinRoom = (roomCode: string, profile: Profile): void => {
    if (this.view.status !== 'IDLE') return
    this.saveProfile(profile)
    this.session = { roomCode, isHost: false, playerId: null, secret: randomId() }
    this.term = 0
    this.set({ status: 'CONNECTING', roomCode, notice: null })
    this.dial()
  }

  leaveRoom = (): void => {
    if (this.room) this.room.close('Chủ phòng đã đóng phòng.')
    else this.link?.close({ type: 'BYE' })
    this.dropRoom()
    this.forgetSaved()
    this.goHome(null)
  }

  /** An offline game waits for its only player to look at it again. The others go on, somebody is waiting there. */
  setHidden(isHidden: boolean): void {
    if (this.view.status === 'OFFLINE') this.room?.setPaused(isHidden)
    // Phones close hidden pages without a word.
    if (isHidden) this.checkpoint()
  }

  /** To be called every now and then: a page that crashes loses only as much as has happened since. */
  checkpoint(): void {
    // Only on top of what is there: somebody may have cleared the storage, and wants it to stay that way.
    if (this.room && read(...this.slotOf(this.view.roomCode))) this.room.checkpoint()
  }

  /** The page is going away. Hanging up right now is what shows the others at once that we are gone. */
  suspend(): void {
    this.checkpoint()
    this.room?.stop()
    clearTimeout(this.redialTimer)
    this.callOffSearch()
    this.hangUp()
  }

  /** `savedCode` null: a new room. */
  private host(savedCode: string | null): void {
    this.set({ status: savedCode ? 'RECONNECTING' : 'CONNECTING', isHost: true, notice: null })
    const [storage, key] = this.slotOf(savedCode)
    this.term = (savedCode && read<RoomSnapshot>(storage, key)?.term) || 0
    this.hangUp = openRoom(savedCode, {
      ...this.roomEvents,
      onOpen: (roomCode) => {
        // Not any earlier: only one tab can hold the code, and "Duplicate tab" would otherwise
        // have two of them run the same room and overwrite each other's snapshots.
        if (this.room) return this.roomEvents.onOpen(roomCode)
        this.callOffSearch()
        this.takeHostSeat(roomCode, savedCode ? read(storage, key) : newRoom(this.view.profile))
      },
    })
  }

  /** While the room is running. */
  private readonly roomEvents: RoomEvents = {
    onOpen: () => {
      this.callOffSearch()
      this.set({ status: 'ONLINE' })
    },
    onOutage: (trouble) => this.set({ status: 'RECONNECTING', trouble }),
    onTaken: () => this.lookForSuccessor(),
    onMessage: (link, raw) => this.room?.receive(link, raw),
    onDrop: (link) => this.room?.drop(link),
    onEnd: (failure, cause) => this.goHome(explain(failure, this.view.roomCode ?? '', cause)),
  }

  /** Runs the room from here on: a new one, the one this tab was running before a reload, or that of a missing host. */
  private takeHostSeat(roomCode: string | null, snapshot: RoomSnapshot | null): void {
    if (snapshot?.version !== SNAPSHOT_VERSION) {
      const which = roomCode ? `phòng ${roomCode}` : 'ván này'
      this.dropRoom()
      this.forgetSaved()
      return this.goHome(
        snapshot?.version
          ? `Bản lưu của ${which} thuộc phiên bản cũ của game nên không chơi tiếp được. Bạn mở ván mới nhé.`
          : `Không còn dữ liệu của ${which} trên máy này.`,
      )
    }
    const [storage, key] = this.slotOf(roomCode)
    const { secrets, state, term = 0 } = snapshot
    this.term = term
    this.session = { roomCode, isHost: true, playerId: state.hostId, secret: secrets[state.hostId] }
    write(this.tabStorage, SESSION_KEY, this.session)
    this.set({ status: roomCode ? 'ONLINE' : 'OFFLINE', isHost: true, roomCode, notice: null, hostLostAt: null, isTakingOver: false })
    const toMyself: Link<HostMessage> = { send: (message) => this.receive(message), close: () => {} }
    const save = (saved: RoomSnapshot) => {
      write(storage, key, saved)
      this.keepSaved(saved.state, roomCode ? undefined : saved)
    }
    const room = new HostRoom(snapshot, toMyself, save, () => this.giveWay())
    if (!roomCode) room.setBotRate(this.botRate)
    this.room = room
    this.link = { send: (message) => room.receive(toMyself, message), close: () => {} }
  }

  // ---------- When the host changes ----------
  // The PeerJS server hands out every id only once, so whoever holds the code of a room is its host. A guest who
  // takes over needs more than half of the guests on their side, because the old host may still be playing with the
  // others, merely out of reach of that server. An old host who then finds the code taken joins as a guest.
  // shortcut: with a single guest there is no majority to ask, so both sides can play on alone until the old host
  // gets back to the server; a lease held by a backend would rule that out.

  /** The code of this room is taken: by another player, or by what the server has yet to forget of this very page. */
  private lookForSuccessor(): void {
    if (this.search) return
    const events = this.guestEvents()
    let link: Link<GuestMessage>
    this.search = dialRoom(this.session!.roomCode!, {
      onOpen: (opened) => {
        link = opened
        link.send(this.introduction())
      },
      onMessage: (raw) => {
        if (!this.search) return events.onMessage(raw)
        const message = raw as HostMessage
        if (message.type !== 'STATE_SYNC' || message.term <= this.term) return
        const hangUp = this.search
        this.search = null
        this.stopHosting()
        this.hangUp = hangUp
        this.link = link
        events.onMessage(raw)
        const { name } = message.state.players.find((p) => p.id === message.state.hostId)!
        this.set({ notice: `Trong lúc bạn mất kết nối, ${name} đã thay bạn làm chủ phòng.` })
      },
      onPing: (ms) => this.search || events.onPing(ms),
      onEnd: (failure, cause) => {
        if (this.search) this.search = null
        else events.onEnd(failure, cause)
      },
    })
  }

  private callOffSearch(): void {
    this.search?.()
    this.search = null
  }

  /** A guest of this room has already played on with a later host, who is away right now. */
  private giveWay(): void {
    this.stopHosting()
    // Without its state, which is out of date, this player cannot take over in turn.
    this.set({ status: 'RECONNECTING', state: null, hostLostAt: Date.now(), trouble: null })
    this.redialTimer = setTimeout(() => this.dial(), REDIAL_MS)
  }

  private stopHosting(): void {
    this.callOffSearch()
    this.hangUp()
    this.dropRoom()
    this.link = null
    this.pendingMoveId = null
    this.session = { ...this.session!, isHost: false }
    write(this.tabStorage, SESSION_KEY, this.session)
    this.set({ isHost: false, isBusy: false, hasTurnLimit: true })
  }

  /** Calls the host right now, and waits for the full time once more. */
  retry = (): void => {
    if (this.view.status !== 'RECONNECTING' || this.view.isHost) return
    clearTimeout(this.redialTimer)
    this.hangUp()
    this.set({ hostLostAt: Date.now(), isTakingOver: false })
    this.dial()
  }

  /** Carries on with the game in place of a host who is gone, as soon as enough of the others agree. */
  takeOver = (): void => {
    const { status, state, roomCode, myId, presence, isTakingOver } = this.view
    if (status !== 'RECONNECTING' || this.room || isTakingOver || !state || !isRunning(state)) return
    clearTimeout(this.redialTimer)
    this.hangUp()
    this.set({ isTakingOver: true })
    const guests = Object.keys(presence).filter((id) => id !== state.hostId && (id === myId || presence[id] === 'ONLINE'))
    const friends = new Map<string, [link: Link<HostMessage>, request: unknown]>()
    let isOpen = false

    const start = () => {
      if (!isOpen || friends.size < Math.floor(guests.length / 2)) return
      clearTimeout(this.redialTimer)
      this.takeHostSeat(roomCode, this.inherit(state))
      for (const [link, request] of friends.values()) this.room!.receive(link, request)
    }
    const giveUp = () => {
      clearTimeout(this.redialTimer)
      this.hangUp()
      this.hasJustTried = true
      this.set({ isTakingOver: false })
      this.redialTimer = setTimeout(() => this.dial(), REDIAL_MS)
    }
    this.redialTimer = setTimeout(giveUp, GATHER_MS)
    this.hangUp = openRoom(roomCode, {
      ...this.roomEvents,
      onOpen: (code) => {
        if (this.room) return this.roomEvents.onOpen(code)
        isOpen = true
        start()
      },
      onTaken: () => (this.room ? this.roomEvents.onTaken() : giveUp()),
      onOutage: (cause) => (this.room ? this.roomEvents.onOutage(cause) : this.view.isTakingOver && giveUp()),
      onMessage: (link, raw) => {
        if (this.room) return this.roomEvents.onMessage(link, raw)
        const request = parseGuestMessage(raw)
        if (request?.type !== 'JOIN_REQUEST' || !request.playerId || this.seals[request.playerId] !== sealOf(request.secret)) return
        if (request.playerId === state.hostId) return giveUp() // back again, and in need of the code
        friends.set(request.playerId, [link, raw])
        start()
      },
      onDrop: (link) => {
        if (this.room) return this.roomEvents.onDrop(link)
        for (const [id, friend] of friends) if (friend[0] === link) friends.delete(id)
      },
    })
  }

  /** The room as this guest has last seen it, with every clock where it stopped. */
  private inherit(state: GameState): RoomSnapshot {
    const { myId, rev, matchStartedAt, turnEndsAt, auctionEndsAt, offerEndsAt, clocksStoppedAt, story } = this.view
    const stoppedAt = clocksStoppedAt ?? Date.now()
    const left = (endsAt: number | null) => endsAt && Math.max(endsAt - stoppedAt, 0)
    return {
      version: SNAPSHOT_VERSION,
      rev,
      state: { ...state, hostId: myId! },
      secrets: { [myId!]: this.session!.secret },
      seals: this.seals,
      matchMs: matchStartedAt && stoppedAt - matchStartedAt,
      savedAt: Date.now(),
      clocks: { turn: left(turnEndsAt), auction: left(auctionEndsAt), offer: left(offerEndsAt), heldTurn: null },
      gameId: this.gameId,
      term: this.term + 1,
      story,
    }
  }

  /** Those who were still there when the host went missing take over in the order in which they sit. */
  private isDueToTakeOver(): boolean {
    const { state, presence, myId, hostLostAt } = this.view
    if (!state || !isRunning(state) || hostLostAt === null || this.hasJustTried) return false
    const heirs = state.players.filter(({ id }) => id !== state.hostId && (id === myId || presence[id] === 'ONLINE'))
    const headStart = heirs.findIndex(({ id }) => id === myId) * HEAD_START_MS
    return Date.now() - hostLostAt >= HOST_WAIT_MS + headStart
  }

  /** Where a room is kept. An offline one belongs to its tab alone, so that two tabs never share a game. */
  private slotOf(roomCode: string | null): [storage: Storage, key: string] {
    return roomCode ? [this.browserStorage, ROOM_KEY + roomCode] : [this.tabStorage, OFFLINE_KEY]
  }

  private dropRoom(): void {
    if (!this.room && !this.session?.isHost) return
    this.room?.stop()
    this.room = null
    const [storage, key] = this.slotOf(this.session!.roomCode)
    storage.removeItem(key)
  }

  private dial(): void {
    this.hasJustTried = false
    this.hangUp = dialRoom(this.session!.roomCode!, this.guestEvents()) // guests always have a code
  }

  private guestEvents(): GuestEvents {
    const startedAt = Date.now()
    return {
      onOpen: (link) => {
        this.link = link
        this.introduceMyself()
      },
      onMessage: (raw) => this.receive(raw as HostMessage),
      onPing: (pingMs) => this.set({ pingMs }),
      onEnd: (failure, cause) => {
        const session = this.session!
        const roomCode = session.roomCode!
        if (this.isOver()) {
          // Quietly: there may be another match in this room.
          this.link = null
          if (this.lastCalls++ < LAST_CALLS) this.redialTimer = setTimeout(() => this.dial(), REDIAL_MS)
          return
        }
        const redialMs = this.link ? REDIAL_MS : startedAt + DIAL_EVERY_MS - Date.now()
        this.link = null
        this.pendingMoveId = null
        // Never got in: say why. Been in before: the host may just be reloading, so keep trying.
        if (!session.playerId || failure === 'UNSUPPORTED') {
          return this.goHome(explain(failure, roomCode, cause))
        }
        // Presence is news from the host, who cannot tell us that it is the one who is gone.
        const { state, presence, hostLostAt, clocksStoppedAt } = this.view
        this.set({
          status: 'RECONNECTING',
          trouble: cause ?? null,
          hostLostAt: hostLostAt ?? Date.now(),
          clocksStoppedAt: clocksStoppedAt ?? Date.now(),
          isBusy: false,
          pingMs: null,
          presence: state ? { ...presence, [state.hostId]: 'OFFLINE' } : presence,
        })
        this.redialTimer = setTimeout(() => (this.isDueToTakeOver() ? this.takeOver() : this.dial()), redialMs)
      },
    }
  }

  private introduction(): GuestMessage {
    const { playerId, secret } = this.session!
    return { type: 'JOIN_REQUEST', playerId, secret, term: this.term, ...this.view.profile }
  }

  private introduceMyself(): void {
    this.link?.send(this.introduction())
  }

  /** The result is in, so it stays on the screen whoever else is still there. */
  private isOver = (): boolean => this.view.state?.phase === 'GAME_OVER'

  private goHome(notice: string | null): void {
    this.room?.stop()
    clearTimeout(this.redialTimer)
    this.callOffSearch()
    this.hangUp(GOODBYE_MS)
    this.hangUp = () => {}
    this.room = null
    this.link = null
    this.session = null
    this.pendingMoveId = null
    this.lastCalls = 0
    this.tabStorage.removeItem(SESSION_KEY)
    this.set({ ...HOME, notice, saved: this.readSaved() })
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

  /** Returns false when it was not sent, because this player is talking too much. */
  sendChat = (text: string): boolean => this.talk({ type: 'CHAT_MSG', text })

  sendEmote = (emote: Emote): boolean => this.talk({ type: 'EMOTE', emote })

  private talk(message: GuestMessage): boolean {
    if (!this.link) return false
    if (!mayTalk(this.talkedAt)) {
      this.set({ notice: 'Bạn nhắn hơi nhanh, nghỉ vài giây rồi nhắn tiếp nhé.' })
      return false
    }
    this.link.send(message)
    return true
  }

  setReady = (isReady: boolean): void => this.link?.send({ type: 'READY', isReady })

  /** Changes this player's name, token or dice, which only has an effect before the game starts. */
  updateProfile = (profile: Profile): void => {
    this.saveProfile(profile)
    if (this.session) this.introduceMyself()
  }

  // Host only. Guests have no room, so nothing happens for them.
  setRules = (rules: HouseRules): void => this.room?.setRules(rules)
  addBot = (bot: BotPersonality): void => this.room?.addBot(bot)
  removeSeat = (id: string): void => this.room?.removeSeat(id)
  rematch = (): void => {
    this.room?.rematch()
    if (this.room) this.set({ hasTurnLimit: true })
  }

  /** Offline only. Kept for the next game as well. */
  setBotRate = (rate: BotRate): void => {
    this.botRate = rate
    if (this.view.status === 'OFFLINE') this.room?.setBotRate(rate)
  }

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
          chat: [...this.view.chat, { id: ++this.lastLineId, playerId, name, text, at: Date.now() }].slice(-CHAT_LINES),
        })
      }
      case 'EMOTE': {
        const { playerId, emote } = message
        const bubble = { id: ++this.lastLineId, playerId, emote }
        this.set({ emotes: [...this.view.emotes.filter((e) => e.playerId !== playerId), bubble] })
        setTimeout(() => this.set({ emotes: this.view.emotes.filter((e) => e !== bubble) }), EMOTE_MS)
        return
      }
      case 'CHRONICLE': {
        const { isFirst, entries, tallies } = message
        return this.set({ story: { entries: isFirst ? entries : [...this.view.story.entries, ...entries], tallies } })
      }
      case 'BYE':
        this.lastCalls = LAST_CALLS
        if (this.isOver()) return
        this.forgetSaved()
        return this.goHome(message.reason)
    }
  }

  private takeState(sync: StateSync): void {
    const { you, rev, state, action, isEdited, presence, answer, gameId, rate } = sync
    if (sync.term < this.term) return
    this.term = sync.term
    this.seals = sync.seals
    this.gameId = gameId
    const session = this.session!
    if (session.playerId !== you) {
      session.playerId = you
      write(this.tabStorage, SESSION_KEY, session)
    }
    const isAnswered = answer !== null && answer.id === this.pendingMoveId
    if (isAnswered) this.pendingMoveId = null
    const { status, isHost, notice, story, state: before } = this.view
    const now = Date.now()
    const { startMs } = paceOf(state.news)
    // If nobody has done anything, this is the same state once more, and its news are old.
    const latest = action || isEdited
      ? state.news.map((event, i) => ({
          id: ++this.lastLineId,
          event,
          showAt: now + startMs[i] / rate,
          isSpotlight: isSpotlight(state.news, i) && rate < SKIPPING_RATE,
          rate,
        }))
      : []
    if (state.phase === 'GAME_OVER') this.countGame(state, you)
    const isLobby = state.phase === 'LOBBY'
    const news = isLobby ? [] : this.view.news
    if (!isHost) this.keepSaved(state)
    this.set({
      status: isHost ? status : 'ONLINE',
      hostLostAt: null,
      isTakingOver: false,
      myId: you,
      rev,
      state,
      presence,
      ready: sync.ready,
      rate,
      auctionEndsAt: sync.auctionMsLeft === null ? null : now + sync.auctionMsLeft,
      turnEndsAt: sync.turnRemainingSec === null ? null : now + sync.turnRemainingSec * 1000,
      offerEndsAt: sync.offerMsLeft === null ? null : now + sync.offerMsLeft,
      matchStartedAt: sync.matchElapsedSec === null ? null : now - sync.matchElapsedSec * 1000,
      clocksStoppedAt: sync.isClockStopped ? now : null,
      matchLengthSec: sync.matchLengthSec,
      isBusy: this.pendingMoveId !== null,
      notice: isAnswered ? answer.error : (changeOfHost(before, state, you) ?? notice),
      news: [...news, ...latest].slice(-NEWS_LINES),
      story: isLobby ? NO_CHRONICLE : before && latest.length > 0 ? chronicle(story, before, state) : story,
    })
  }

  /** Once per game, however often its result arrives. */
  private countGame({ winnerId, isTampered }: GameState, myId: string): void {
    if (isTampered) return
    if (read<{ lastGame: string }>(this.browserStorage, STATS_KEY)?.lastGame === this.gameId) return
    const { played, won } = this.readStats()
    const stats = { played: played + 1, won: won + (winnerId === myId ? 1 : 0) }
    write(this.browserStorage, STATS_KEY, { ...stats, lastGame: this.gameId })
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

  /** Leaves the way back for another tab. Nobody needs one into a game that is over, or that has yet to begin offline. */
  private keepSaved(state: GameState, room?: RoomSnapshot): void {
    if (state.phase === 'GAME_OVER') return this.forgetSaved()
    if (state.phase === 'LOBBY' && !this.session!.roomCode) return
    const saved: SavedGame = { session: this.session!, savedAt: Date.now(), room }
    write(this.browserStorage, RESUME_KEY, saved)
  }

  /** Another tab may have left one of its own there. */
  private forgetSaved(): void {
    const saved = read<SavedGame>(this.browserStorage, RESUME_KEY)
    if (saved && saved.session?.secret === this.session?.secret) this.browserStorage.removeItem(RESUME_KEY)
  }

  private readSaved(): MultiplayerView['saved'] {
    const saved = read<Partial<SavedGame>>(this.browserStorage, RESUME_KEY)
    if (!saved?.session || !saved.savedAt) return null
    const { session, savedAt, room } = saved
    // Nobody waits for a day. A game against bots does.
    if (session.roomCode ? Date.now() - savedAt > DAY_MS : room?.version !== SNAPSHOT_VERSION) return null
    if (session.roomCode && session.isHost && !read(this.browserStorage, ROOM_KEY + session.roomCode)) return null
    return { roomCode: session.roomCode, savedAt }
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
