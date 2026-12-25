import { applyAdminAction, getAdminError } from '../engine/adminActions'
import { applyAction, createLobby, getActionError } from '../engine/reducer'
import type { AdminAction, BotPersonality, DiceSet, GameAction, GameState, HouseRules, Seat, Token } from '../engine/types'
import { nextAutoMove, timeoutMove } from './autopilot'
import { INTRO_MS, paceOf, TURN_SEC } from './pace'
import {
  MAX_PLAYERS,
  parseGuestMessage,
  randomId,
  TOKENS,
  type GuestMessage,
  type HostMessage,
  type JoinRequest,
  type Link,
  type Presence,
  type Profile,
  type StateSync,
} from './protocol'

export const AUCTION_MS = 10_000
/** Time to reload the page, or to go from Wi-Fi to mobile data, before the seat is given away. */
export const GRACE_MS = 15_000
/** Time for a person to think about a bot's offer before the bot takes it back and plays on. */
export const OFFER_MS = 18_000
/** Longer than the longest walk that a screen shows, and a page reload in the middle of it. */
export const WALK_MS = 10_000
const botDelay = () => 800 + Math.random() * 400

export const BOT_NAMES: Record<BotPersonality, string> = {
  AGGRESSIVE: 'Hổ Báo',
  TRADER: 'Cò Đất',
  CAUTIOUS: 'Chắc Cốp',
}
const BOT_DICE: Record<BotPersonality, DiceSet> = { AGGRESSIVE: 'DRAGON', TRADER: 'CERAMIC', CAUTIOUS: 'WOOD' }

type Timer = ReturnType<typeof setTimeout>

const msUntil = (time: number | null): number | null => (time === null ? null : Math.max(0, time - Date.now()))
const toSec = (ms: number | null): number | null => ms && ms / 1000

interface Human {
  /** Shared with this player's browser only: proves that whoever returns is the same person. */
  secret: string
  link: Link<HostMessage> | null
  answer: StateSync['answer']
  /** A bot is playing this seat until its owner returns. */
  hasStandIn: boolean
  graceTimer?: Timer
}

/** To be raised whenever the rules or the shape of the state change: a game from before cannot go on. */
export const SNAPSHOT_VERSION = 4

/** Everything the host needs to carry on after a reload. Holds secrets, so it never leaves the host. */
export interface RoomSnapshot {
  version: number
  rev: number
  state: GameState
  secrets: Record<string, string>
  /** For how long the game had been running. Null in the lobby. */
  matchMs: number | null
  savedAt: number
}

export function newRoom(host: Profile): RoomSnapshot {
  const id = randomId()
  const rules: HouseRules = {
    speedMode: false,
    freeParkingJackpot: false,
    doubleGoBonus: false,
    startingCash: 2000,
    matchDurationSec: 900,
    survivalMode: false,
  }
  const state = createLobby(id, [{ id, bot: null, ...distinct(host, []) }], rules)
  const secrets = { [id]: randomId() }
  return { version: SNAPSHOT_VERSION, rev: 0, state, secrets, matchMs: null, savedAt: Date.now() }
}

/** Nobody shares a name or a token: a number is added, or another token is handed out. Dice may be the same. */
function distinct(wanted: Profile, others: Profile[], currentToken = wanted.token): Profile {
  const base = wanted.name || 'Khách'
  let name = base
  for (let n = 2; others.some((o) => o.name === name); n++) name = `${base} ${n}`
  const isFree = (token: Token) => others.every((o) => o.token !== token)
  return { name, token: [wanted.token, currentToken, ...TOKENS].find(isFree)!, dice: wanted.dice }
}

/**
 * The one place where the game is played: the only holder of the real state, of the clock and of
 * the bots. Knows nothing about PeerJS, and treats the host's own screen as just another link.
 * An offline game is a room with no other links.
 */
export class HostRoom {
  private readonly save: (snapshot: RoomSnapshot) => void
  private state: GameState
  private rev: number
  private readonly humans = new Map<string, Human>()

  /** `bidCount` that the running countdown belongs to; null without an auction. */
  private timedBid: number | null = null
  private auctionEndsAt = 0
  private auctionTimer?: Timer

  /** When the host decides for whoever has to. */
  private turnEndsAt: number | null = null
  private turnTimer?: Timer
  /** When the curtain opened, moved on by every pause. */
  private matchStartedAt: number | null
  private matchTimer?: Timer
  private pausedAt: number | null = null
  /** Since when all clocks stand still because the host wants it so. Everything else goes on. */
  private clocksStoppedAt: number | null = null
  private hasTurnLimit = true

  /** What the automatic move that is on its way will respond to. */
  private autoKey: string | null = null
  private autoTimer?: Timer

  constructor(
    { rev, state, secrets, matchMs }: RoomSnapshot,
    hostLink: Link<HostMessage>,
    save: (snapshot: RoomSnapshot) => void,
  ) {
    this.save = save
    this.state = state
    this.rev = rev
    this.matchStartedAt = matchMs === null ? null : Date.now() - matchMs
    for (const [id, secret] of Object.entries(secrets)) {
      const isHost = id === this.state.hostId
      this.humans.set(id, { secret, link: isHost ? hostLink : null, answer: null, hasStandIn: false })
      if (!isHost) this.startGrace(id)
    }
    this.commit(this.state)
  }

  // ---------- Connections ----------

  receive(link: Link<HostMessage>, raw: unknown): void {
    const message = parseGuestMessage(raw)
    if (!message) return
    if (message.type === 'JOIN_REQUEST') return this.join(link, message)

    // Who is talking follows from the connection alone, never from anything inside the message.
    const playerId = this.playerOn(link)
    if (!playerId) return
    switch (message.type) {
      case 'PLAYER_ACTION':
        return this.play(playerId, message)
      case 'CHAT_MSG':
        return this.tellAll({ type: 'CHAT_MSG', playerId, text: message.text })
      case 'EMOTE':
        return this.tellAll({ type: 'EMOTE', playerId, emote: message.emote })
      case 'BYE':
        this.humans.get(playerId)!.link = null
        return this.giveSeatAway(playerId)
    }
  }

  /** The connection broke. The seat is kept for a while, in case its owner is only reloading. */
  drop(link: Link<HostMessage>): void {
    const id = this.playerOn(link)
    if (!id) return
    this.humans.get(id)!.link = null
    this.startGrace(id)
    this.refresh()
  }

  /** Ends the room for everyone. */
  close(reason: string): void {
    this.stop()
    for (const { link } of this.humans.values()) link?.close({ type: 'BYE', reason })
  }

  /** Silences every timer, so that nothing happens in this room any more. */
  stop(): void {
    for (const timer of [this.auctionTimer, this.turnTimer, this.matchTimer, this.autoTimer]) clearTimeout(timer)
    for (const { graceTimer } of this.humans.values()) clearTimeout(graceTimer)
  }

  /** Stops every clock, and lets them go on from there. Only for a game in which nobody else is waiting. */
  setPaused(isPaused: boolean): void {
    if (isPaused === (this.pausedAt !== null)) return
    if (isPaused) {
      this.stop()
      this.pausedAt = Date.now()
      return
    }
    if (this.matchStartedAt !== null && this.clocksStoppedAt === null) this.matchStartedAt += Date.now() - this.pausedAt!
    this.pausedAt = null
    this.timedBid = null
    this.autoKey = null
    this.commit(this.state)
  }

  private playerOn(link: Link<HostMessage>): string | undefined {
    return [...this.humans].find(([, human]) => human.link === link)?.[0]
  }

  private join(link: Link<HostMessage>, request: JoinRequest): void {
    const { players, phase } = this.state
    const seated = this.playerOn(link)
    if (seated) return this.changeProfile(seated, request)

    const { playerId, secret } = request
    if (playerId && this.humans.get(playerId)?.secret === secret) return this.welcomeBack(playerId, link)

    if (phase !== 'LOBBY') {
      return link.close({ type: 'BYE', reason: 'Ván này đã bắt đầu nên không vào thêm được nữa.' })
    }
    if (players.length >= MAX_PLAYERS) {
      return link.close({ type: 'BYE', reason: `Phòng đã đủ ${MAX_PLAYERS} người.` })
    }
    const id = randomId()
    this.humans.set(id, { secret, link, answer: null, hasStandIn: false })
    this.editLobby([...players, { id, bot: null, ...distinct(request, players) }])
  }

  private welcomeBack(id: string, link: Link<HostMessage>): void {
    const human = this.humans.get(id)!
    const oldLink = human.link
    clearTimeout(human.graceTimer)
    Object.assign(human, { link, answer: null, hasStandIn: false })
    // Only now, so that closing it does not count as this player dropping out.
    oldLink?.close({ type: 'BYE', reason: 'Bạn vừa mở phòng này ở một tab khác.' })
    this.refresh()
  }

  private startGrace(id: string): void {
    this.humans.get(id)!.graceTimer = setTimeout(() => this.giveSeatAway(id), GRACE_MS)
  }

  private giveSeatAway(id: string): void {
    if (this.state.phase === 'LOBBY') return this.removeSeat(id)
    this.humans.get(id)!.hasStandIn = true
    this.refresh()
  }

  // ---------- Lobby ----------

  setRules(rules: HouseRules): void {
    if (this.state.phase === 'LOBBY') this.editLobby(this.state.players, rules)
  }

  addBot(bot: BotPersonality): void {
    const { players, phase } = this.state
    if (phase !== 'LOBBY' || players.length >= MAX_PLAYERS) return
    const wanted = { name: BOT_NAMES[bot], token: TOKENS[0], dice: BOT_DICE[bot] }
    this.editLobby([...players, { id: randomId(), bot, ...distinct(wanted, players) }])
  }

  /** For bots and for people who are gone. Nobody gets thrown out while they are connected. */
  removeSeat(id: string): void {
    const human = this.humans.get(id)
    if (this.state.phase !== 'LOBBY' || human?.link) return
    clearTimeout(human?.graceTimer)
    this.humans.delete(id)
    this.editLobby(this.state.players.filter((p) => p.id !== id))
  }

  private changeProfile(id: string, wanted: Profile): void {
    const { players, phase } = this.state
    if (phase !== 'LOBBY') return
    const others = players.filter((p) => p.id !== id)
    this.editLobby(players.map((p) => (p.id === id ? { ...p, ...distinct(wanted, others, p.token) } : p)))
  }

  private editLobby(seats: Seat[], rules = this.state.rules): void {
    this.commit(createLobby(this.state.hostId, seats, rules))
  }

  // ---------- Dashboard ----------
  // For the host's own hands only. What comes over a connection ends up in `receive`, from where nothing leads here.

  /** Returns why it cannot be done, or null once every screen has been told. */
  admin(action: AdminAction): string | null {
    const error = getAdminError(this.state, action)
    if (!error) this.commit(applyAdminAction(this.state, action, Math.random), null, true)
    return error
  }

  /** The match, the turns and auctions wait. Bots and people do not. */
  pauseTimers(isStopped: boolean): void {
    if (isStopped === (this.clocksStoppedAt !== null)) return
    if (!isStopped && this.matchStartedAt !== null) this.matchStartedAt += Date.now() - this.clocksStoppedAt!
    this.clocksStoppedAt = isStopped ? Date.now() : null
    this.tamper()
  }

  /** Whether time runs out for whoever has to decide. */
  setTurnLimit(isOn: boolean): void {
    this.hasTurnLimit = isOn
    this.tamper()
  }

  /** Does nothing for a game without a limit. */
  setMatchRemainingSec(sec: number): void {
    const { matchDurationSec } = this.state.rules
    if (matchDurationSec === null || this.matchStartedAt === null) return
    this.matchStartedAt = this.now() - (matchDurationSec - sec) * 1000
    this.tamper()
  }

  private tamper(): void {
    this.commit({ ...this.state, isTampered: true })
  }

  /** On the clocks of the game. */
  private readonly now = (): number => this.clocksStoppedAt ?? Date.now()

  // ---------- Game ----------

  private play(playerId: string, { id, move }: Extract<GuestMessage, { type: 'PLAYER_ACTION' }>): void {
    const human = this.humans.get(playerId)!
    // The same click arriving twice gets the same answer, but is not played again.
    if (human.answer && id <= human.answer.id) return this.sync(playerId)
    const action = { ...move, playerId } as GameAction
    const error = getActionError(this.state, action)
    human.answer = { id, error }
    if (error) this.sync(playerId)
    else this.apply(action)
  }

  /** The host's own screen has shown the walk of a player who has no screen: a bot, or somebody gone. */
  finishMove(): void {
    const { phase, players, currentPlayerIndex } = this.state
    const { id } = players[currentPlayerIndex]
    if (phase === 'MOVING' && !this.humans.get(id)?.link) this.apply({ type: 'FINISH_MOVE', playerId: id })
  }

  private apply(action: GameAction): void {
    const next = applyAction(this.state, action, Math.random)
    if (next !== this.state) this.commit(next, action)
  }

  /** Every change of the game itself goes through here. */
  private commit(next: GameState, action: GameAction | null = null, isEdited = false): void {
    this.state = next
    this.rev++
    // A walk can still end while paused, because the screen tells so. Nothing else happens then.
    if (this.pausedAt === null) {
      this.timeAuction()
      this.timeTurn()
      this.timeMatch()
    }
    this.save({
      version: SNAPSHOT_VERSION,
      rev: this.rev,
      state: next,
      secrets: Object.fromEntries([...this.humans].map(([id, human]) => [id, human.secret])),
      matchMs: this.matchMs(),
      savedAt: Date.now(),
    })
    this.syncAll(action, isEdited)
    this.wakeBots()
  }

  /** Someone came or went; the game itself is unchanged. */
  private refresh(): void {
    this.syncAll(null)
    this.wakeBots()
  }

  /** The opening of an auction and every new bid get the full countdown; passing does not. */
  private timeAuction(): void {
    const bidCount = this.clocksStoppedAt === null ? (this.state.auction?.bidCount ?? null) : null
    if (bidCount === this.timedBid) return
    this.timedBid = bidCount
    clearTimeout(this.auctionTimer)
    if (bidCount === null) return
    this.auctionEndsAt = Date.now() + AUCTION_MS
    this.auctionTimer = setTimeout(
      () => this.apply({ type: 'RESOLVE_AUCTION', playerId: this.state.hostId, bidCount }),
      AUCTION_MS,
    )
  }

  /** Whoever has to decide next gets the full time, from when all screens have shown what led to it. */
  private timeTurn(): void {
    clearTimeout(this.turnTimer)
    const sec = TURN_SEC[this.state.phase]
    this.turnEndsAt = null
    if (sec === undefined || !this.hasTurnLimit || this.clocksStoppedAt !== null) return
    const ms = paceOf(this.state.news).endMs + sec * 1000
    this.turnEndsAt = Date.now() + ms
    this.turnTimer = setTimeout(() => this.apply(timeoutMove(this.state)), ms)
  }

  /** Time that runs out during a walk ends the game right after it, with the next change. Survival has no limit. */
  private timeMatch(): void {
    clearTimeout(this.matchTimer)
    const { phase, rules, hostId } = this.state
    if (phase === 'LOBBY' || phase === 'GAME_OVER') {
      this.matchStartedAt = null
      return
    }
    this.matchStartedAt ??= this.now() + INTRO_MS
    if (rules.matchDurationSec === null || this.clocksStoppedAt !== null) return
    this.matchTimer = setTimeout(
      () => this.apply({ type: 'END_BY_TIMEOUT', playerId: hostId }),
      msUntil(this.matchStartedAt + rules.matchDurationSec * 1000)!,
    )
  }

  private matchMs(): number | null {
    return this.matchStartedAt && this.now() - this.matchStartedAt
  }

  /** Keeps one automatic move on its way for as long as the game is waiting for one. */
  private wakeBots(): void {
    if (this.pausedAt !== null) return
    const move = nextAutoMove(this.state, this.standIns())
    // Every new situation gets its own full delay. Bids are the exception: a bot that is already
    // thinking goes on, or a fast bidder could keep it quiet forever.
    const situation = this.state.phase === 'AUCTION' ? 'bidding' : this.rev
    const key = move && `${situation} ${move.action.playerId} ${move.isWithdrawal}`
    if (key === this.autoKey) return
    this.autoKey = key
    clearTimeout(this.autoTimer)
    if (!move) return
    this.autoTimer = setTimeout(
      () => {
        this.autoKey = null
        // Decided again, because the game may have changed in the meantime.
        const due = nextAutoMove(this.state, this.standIns())
        if (due) this.apply(due.action)
      },
      move.isWithdrawal
        ? OFFER_MS
        : move.action.type === 'FINISH_MOVE'
          ? WALK_MS
          : paceOf(this.state.news).endMs + botDelay(),
    )
  }

  private standIns(): Set<string> {
    return new Set([...this.humans].filter(([, human]) => human.hasStandIn).map(([id]) => id))
  }

  // ---------- Broadcasting ----------

  private tellAll(message: HostMessage): void {
    for (const { link } of this.humans.values()) link?.send(message)
  }

  private syncAll(action: GameAction | null, isEdited = false): void {
    for (const id of this.humans.keys()) this.sync(id, action, isEdited)
  }

  private sync(id: string, action: GameAction | null = null, isEdited = false): void {
    const { link, answer } = this.humans.get(id)!
    link?.send({
      type: 'STATE_SYNC',
      you: id,
      rev: this.rev,
      state: this.state,
      action,
      isEdited,
      presence: this.presence(),
      auctionMsLeft: this.timedBid === null ? null : msUntil(this.auctionEndsAt),
      turnRemainingSec: toSec(msUntil(this.turnEndsAt)),
      matchElapsedSec: toSec(this.matchMs()),
      isClockStopped: this.clocksStoppedAt !== null,
      answer,
    })
  }

  private presence(): Record<string, Presence> {
    return Object.fromEntries(
      [...this.humans].map(([id, { link, hasStandIn }]) => [
        id,
        link ? 'ONLINE' : hasStandIn ? 'STAND_IN' : 'OFFLINE',
      ]),
    )
  }
}
