import type { GameEvent, Phase } from '../engine/types'

/** From the throw until both dice lie still. */
export const DICE_MS = 1350
/** When a die hits the board, as shares of that time. Seen and heard at once. */
export const DICE_BOUNCES = [0.34, 0.6, 0.78, 0.9] as const
/** How long an event card stays in the middle of the screen. */
export const SPOTLIGHT_MS = 2500
/** The curtain opens, and a banner shows who plays in which order. */
export const INTRO_MS = 3200

/** Time to decide, by phase. An auction has a clock of its own, and a walk leaves nothing to decide. */
export const TURN_SEC: Partial<Record<Phase, number>> = { ROLL: 15, ACTION: 20, DEBT_RESOLUTION: 20, END_TURN: 20 }

/** What the clock of the match shows, in seconds: what is left or, in a game without a limit, how long it has been. */
export function matchSeconds(startedAt: number, limitSec: number | null, now: number): number {
  // It starts with the curtain, which has yet to open when the clock is first seen.
  const elapsed = Math.max(now - startedAt, 0) / 1000
  return limitSec === null ? Math.floor(elapsed) : Math.max(Math.ceil(limitSec - elapsed), 0)
}

/** 95 -> 1:35 */
export const clockText = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** With less than this left, the clock of a game with a limit is red. */
export const ENDING_SEC = 120

const SPOTLIGHTS: readonly GameEvent['kind'][] = ['CARD', 'TAX', 'JAIL', 'JACKPOT', 'MONOPOLY']

/** Whether an event gets a card in the middle of the screen. */
export const isSpotlight = (news: readonly GameEvent[], index: number): boolean =>
  // The drawn card that sends someone to jail already says so.
  SPOTLIGHTS.includes(news[index].kind) && !(news[index].kind === 'JAIL' && news[index - 1]?.kind === 'CARD')

/**
 * How all screens show the outcome of a move, one thing after the other: when each event is due, and
 * when the last one is over. Until then the host keeps the bots and the clock of the next player waiting.
 */
export function paceOf(news: readonly GameEvent[]): { startMs: number[]; endMs: number } {
  let endMs = 0
  const startMs = news.map(({ kind }, i) => {
    if (kind === 'ROLL') return (endMs += DICE_MS) // no announcement before the dice lie still
    const start = endMs
    if (kind === 'START') endMs += INTRO_MS
    else if (isSpotlight(news, i)) endMs += SPOTLIGHT_MS
    return start
  })
  return { startMs, endMs }
}
