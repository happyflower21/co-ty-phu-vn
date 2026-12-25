import { useEffect, useState, useSyncExternalStore } from 'react'
import { completeColors, WINNING_COLORS } from '../engine/reducer'
import type { GameState } from '../engine/types'
import type { NewsItem } from '../network/multiplayerGame'
import { ENDING_SEC, matchSeconds } from '../network/pace'

/** Long enough to read one line of news. */
const READ_MS = 900

const every = (ms: number) => (onTick: () => void) => {
  const timer = setInterval(onTick, ms)
  return () => clearInterval(timer)
}
const everyTick = every(200)
const everyBlink = every(50)

/**
 * Whole seconds until `endsAt`, which stand still from `stoppedAt` on. Re-renders once a second, so only the
 * smallest component possible should use it.
 */
export function useSecondsLeft(endsAt: number | null, stoppedAt: number | null = null): number | null {
  return useSyncExternalStore(everyTick, () => endsAt && Math.max(Math.ceil((endsAt - (stoppedAt ?? Date.now())) / 1000), 0))
}

/** The same for the clock of the match, which stands still from `stoppedAt` on. */
export function useMatchSeconds(startedAt: number | null, limitSec: number | null, stoppedAt: number | null): number | null {
  return useSyncExternalStore(everyTick, () => startedAt && matchSeconds(startedAt, limitSec, stoppedAt ?? Date.now()))
}

/** Whether the match may be over soon: the time is running out, or somebody is one color short of winning. */
export function isTense({ phase, rules, players }: GameState, startedAt: number | null, now: number, colorsOf: (playerId: string) => number): boolean {
  if (phase === 'LOBBY' || phase === 'GAME_OVER') return false
  const limitSec = rules.matchDurationSec
  if (limitSec !== null && startedAt !== null && matchSeconds(startedAt, limitSec, now) < ENDING_SEC) return true
  return !rules.survivalMode && players.some(({ id, bankrupt }) => !bankrupt && colorsOf(id) >= WINNING_COLORS - 1)
}

/** Only renders anew when that changes. */
export function useTension(state: GameState | null, startedAt: number | null, stoppedAt: number | null): boolean {
  return useSyncExternalStore(everyTick, () => state !== null && isTense(state, startedAt, stoppedAt ?? Date.now(), (id) => completeColors(state, id).length))
}

/** The news whose time has come, oldest first. */
export function useDueNews(news: NewsItem[]): NewsItem[] {
  const count = useSyncExternalStore(everyBlink, () => news.findLastIndex(({ showAt }) => showAt <= Date.now()) + 1)
  return news.slice(0, count)
}

/** One of the due news until `showMs` at its own pace after its time has come, unless it is closed earlier. */
export function useShown(item: NewsItem | undefined, showMs: number): [NewsItem | null, close: () => void] {
  const [closedId, setClosedId] = useState(0)
  const isOver = useSyncExternalStore(everyBlink, () => !item || Date.now() >= item.showAt + showMs / item.rate)
  return [item && !isOver && item.id !== closedId ? item : null, () => setClosedId(item?.id ?? 0)]
}

/** Goes through the due news one by one, so that each can be read, however many come at once. */
export function useTicker(due: NewsItem[]): NewsItem | undefined {
  const [shown, setShown] = useState({ id: 0, since: 0 })
  const { id: next, rate = 1 } = due.find(({ id }) => id > shown.id) ?? {}
  useEffect(() => {
    if (next === undefined) return
    // Not below zero: timers count in 32 bits, where a very negative delay turns into a very long one.
    const wait = Math.max(shown.since + READ_MS / rate - Date.now(), 0)
    const timer = setTimeout(() => setShown({ id: next, since: Date.now() }), wait)
    return () => clearTimeout(timer)
  }, [next, rate, shown])
  return due.find(({ id }) => id === shown.id)
}
