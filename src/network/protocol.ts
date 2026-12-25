import type { Entry, Tally } from '../engine/chronicle'
import type { DiceSet, GameAction, GameState, Token } from '../engine/types'

export const MAX_PLAYERS = 4
export const MAX_NAME_LENGTH = 16
export const MAX_CHAT_LENGTH = 200
/** Chat lines and emotes together: this many within this time. */
const TALK_LIMIT = 5
const TALK_MS = 8_000
/** Far above any honest message. Keeps one guest from inflating what everybody else gets synced. */
const MAX_MESSAGE_LENGTH = 1000
const SECRET_LENGTH = 32

export const TOKENS: readonly Token[] = ['ROBOT', 'CUB', 'PHO', 'PHIN', 'DRAGON', 'CYCLO']
export const DICE_SETS: readonly DiceSet[] = ['CREAM', 'CERAMIC', 'WOOD', 'DRAGON']
export const EMOTES = ['😂', '😭', '😡', '🤑', '👏', '🙏'] as const
export type Emote = (typeof EMOTES)[number]

export interface Profile {
  name: string
  token: Token
  dice: DiceSet
}

type WithoutPlayer<T> = T extends unknown ? Omit<T, 'playerId'> : never

/** An action as players send it. It names no player: the host knows who sits on which connection. */
export type Move = WithoutPlayer<GameAction>

/** STAND_IN: away for so long that a bot plays the seat until its owner returns. */
export type Presence = 'ONLINE' | 'OFFLINE' | 'STAND_IN'

export interface JoinRequest extends Profile {
  type: 'JOIN_REQUEST'
  /** The seat to take back after a reload or an outage; only granted along with its secret. */
  playerId: string | null
  secret: string
  /** The latest host that this player has heard from; see `StateSync.term`. */
  term: number
}

export type GuestMessage =
  /** Sent again from inside the lobby to change name, token or dice. */
  | JoinRequest
  /** `id` goes up with every move, so one that arrives twice is played once. */
  | { type: 'PLAYER_ACTION'; id: number; move: Move }
  | { type: 'CHAT_MSG'; text: string }
  | { type: 'EMOTE'; emote: Emote }
  /** Only a sign for the host, who may start without it. */
  | { type: 'READY'; isReady: boolean }
  /** Leaving for good, unlike a connection that merely dropped. */
  | { type: 'BYE' }

export interface StateSync {
  type: 'STATE_SYNC'
  /** The receiver's own player id, handed out by the host. */
  you: string
  /** Goes up with every change of `state`. */
  rev: number
  state: GameState
  /** What led to this state; null for lobby changes, refusals and people coming or going. */
  action: GameAction | null
  /** The host has changed it from the dashboard instead. */
  isEdited: boolean
  /** Humans only. */
  presence: Record<string, Presence>
  /** Who is ready to start. Of no meaning outside of the lobby. */
  ready: string[]
  /** Another one for every match, also in the same room. */
  gameId: string
  /** Goes up by one whenever another player takes over as the host. Of two hosts, the higher one is right. */
  term: number
  /** For whoever takes over: proves who owns which seat. See seal.ts. */
  seals: Record<string, string>
  /** How many times as fast as usual the last move is to be shown. */
  rate: number
  // All of these are relative, because the clocks of two computers never agree. Null while not running.
  auctionMsLeft: number | null
  /** Until the host decides for whoever has to. More than the time to decide while the last move is still being shown. */
  turnRemainingSec: number | null
  /** Until the offer on the table is taken back. The clock of the turn waits for that long. */
  offerMsLeft: number | null
  /** Since the curtain opened: below zero until then. */
  matchElapsedSec: number | null
  /** How long the match has taken, once it is over. */
  matchLengthSec: number | null
  /** The host has stopped every clock, and they show the same for as long as that lasts. */
  isClockStopped: boolean
  /** The host's reply to the receiver's latest move. */
  answer: { id: number; error: string | null } | null
}

export type HostMessage =
  | StateSync
  | { type: 'CHAT_MSG'; playerId: string; text: string }
  | { type: 'EMOTE'; playerId: string; emote: Emote }
  /** For a screen that has not seen the match from the start. In parts, as PeerJS has a limit for each message. */
  | { type: 'CHRONICLE'; isFirst: boolean; entries: Entry[]; tallies: Record<string, Tally> }
  /** The receiver is out and must not reconnect on its own. */
  | { type: 'BYE'; reason: string }

/** Both ways, several times a minute, to notice connections that died without saying so. */
export type Heartbeat = { type: 'PING' | 'PONG'; sentAt: number }

/** One open connection, seen from either end. */
export interface Link<Out> {
  send(message: Out): void
  /** Closes the connection once `lastWord` has got through. */
  close(lastWord: Out): void
}

/** crypto.randomUUID is missing on plain http, which is what a phone on the same Wi-Fi gets from the dev server. */
export const randomId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(SECRET_LENGTH / 2)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')

/**
 * Whether a player may say something more right now, given when they last did. Adds this time if so.
 * The host goes by it so that nobody can flood the table, and every screen so that it can say why.
 */
export function mayTalk(times: number[], now = Date.now()): boolean {
  while (times.length > 0 && now - times[0] >= TALK_MS) times.shift()
  if (times.length >= TALK_LIMIT) return false
  times.push(now)
  return true
}

/** The four letters of a room code, or null. Also understands a whole invite link pasted in. */
export function parseRoomCode(text: string | null): string | null {
  const code = (text?.match(/[?&]room=([^&#]*)/)?.[1] ?? text ?? '').trim().toUpperCase()
  return /^[A-Z]{4}$/.test(code) ? code : null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

function cleanText(raw: unknown, maxLength: number): string {
  if (typeof raw !== 'string') return ''
  // \p{C}: control and direction-changing characters, which can scramble the text around them.
  const text = raw.normalize('NFC').replace(/[\s\p{C}]+/gu, ' ').trim()
  return Array.from(text).slice(0, maxLength).join('').trim()
}

export function cleanProfile(raw: unknown): Profile {
  const { name, token, dice } = isRecord(raw) ? raw : {}
  return {
    name: cleanText(name, MAX_NAME_LENGTH),
    token: TOKENS.find((known) => known === token) ?? TOKENS[0],
    dice: DICE_SETS.find((known) => known === dice) ?? DICE_SETS[0],
  }
}

/**
 * Guest messages come from other people's browsers: whatever is malformed becomes null.
 * Whether a move is legal is for the engine to say.
 */
export function parseGuestMessage(raw: unknown): GuestMessage | null {
  if (!isRecord(raw) || JSON.stringify(raw).length > MAX_MESSAGE_LENGTH) return null
  switch (raw.type) {
    case 'JOIN_REQUEST': {
      const { playerId, secret, term } = raw
      if (typeof secret !== 'string' || secret.length !== SECRET_LENGTH) return null
      return {
        type: 'JOIN_REQUEST',
        playerId: typeof playerId === 'string' ? playerId : null,
        secret,
        term: Number.isSafeInteger(term) ? (term as number) : 0,
        ...cleanProfile(raw),
      }
    }
    case 'PLAYER_ACTION': {
      const { id, move } = raw
      if (!Number.isInteger(id) || !isRecord(move)) return null
      // Only the host's own dashboard may do that, and it does not talk through a connection. The engine
      // would refuse these as well, but nobody else has any business sending them in the first place.
      if (typeof move.type !== 'string' || move.type.startsWith('ADMIN_')) return null
      return { type: 'PLAYER_ACTION', id: id as number, move: move as unknown as Move }
    }
    case 'CHAT_MSG': {
      const text = cleanText(raw.text, MAX_CHAT_LENGTH)
      return text ? { type: 'CHAT_MSG', text } : null
    }
    case 'EMOTE': {
      const emote = EMOTES.find((known) => known === raw.emote)
      return emote ? { type: 'EMOTE', emote } : null
    }
    case 'READY':
      return { type: 'READY', isReady: raw.isReady === true }
    case 'BYE':
      return { type: 'BYE' }
    default:
      return null
  }
}
