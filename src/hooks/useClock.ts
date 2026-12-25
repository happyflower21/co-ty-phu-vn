import { useEffect, useState, useSyncExternalStore } from 'react'
import type { NewsItem } from '../network/multiplayerGame'
import { matchSeconds } from '../network/pace'

/** Long enough to read one line of news. */
const READ_MS = 900

const every = (ms: number) => (onTick: () => void) => {
  const timer = setInterval(onTick, ms)
  return () => clearInterval(timer)
}
const everyTick = every(200)
const everyBlink = every(50)

/** Whole seconds until `endsAt`. Re-renders once a second, so only the smallest component possible should use it. */
export function useSecondsLeft(endsAt: number | null): number | null {
  return useSyncExternalStore(everyTick, () => endsAt && Math.max(Math.ceil((endsAt - Date.now()) / 1000), 0))
}

/** The same for the clock of the match. */
export function useMatchSeconds(startedAt: number | null, limitSec: number | null): number | null {
  return useSyncExternalStore(everyTick, () => startedAt && matchSeconds(startedAt, limitSec, Date.now()))
}

/** The news whose time has come, oldest first. */
export function useDueNews(news: NewsItem[]): NewsItem[] {
  const count = useSyncExternalStore(everyBlink, () => news.findLastIndex(({ showAt }) => showAt <= Date.now()) + 1)
  return news.slice(0, count)
}

/** One of the due news until `showMs` after its time has come, unless it is closed earlier. */
export function useShown(item: NewsItem | undefined, showMs: number): [NewsItem | null, close: () => void] {
  const [closedId, setClosedId] = useState(0)
  const isOver = useSyncExternalStore(everyBlink, () => !item || Date.now() >= item.showAt + showMs)
  return [item && !isOver && item.id !== closedId ? item : null, () => setClosedId(item?.id ?? 0)]
}

/** Goes through the due news one by one, so that each can be read, however many come at once. */
export function useTicker(due: NewsItem[]): NewsItem | undefined {
  const [shown, setShown] = useState({ id: 0, since: 0 })
  const next = due.find(({ id }) => id > shown.id)?.id
  useEffect(() => {
    if (next === undefined) return
    // Not below zero: timers count in 32 bits, where a very negative delay turns into a very long one.
    const wait = Math.max(shown.since + READ_MS - Date.now(), 0)
    const timer = setTimeout(() => setShown({ id: next, since: Date.now() }), wait)
    return () => clearTimeout(timer)
  }, [next, shown])
  return due.find(({ id }) => id === shown.id)
}
