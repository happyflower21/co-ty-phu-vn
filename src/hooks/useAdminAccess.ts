import { useEffect, useEffectEvent, useRef, useState } from 'react'

// Who gets to the dashboard. The PIN only keeps curious people out: it is part of the published page, where
// anybody who looks for it will find it. What protects a game is that only its host can change it, see HostRoom.

const PIN: string = import.meta.env.VITE_ADMIN_PIN || '8888'
const KEY = 'cotyphuvn:admin'
const KNOCKS = 5
const KNOCK_MS = 2500

/** The latest knocks that are close enough together to count as one, given those before. */
export const knock = (before: readonly number[], now: number): number[] => [...before.filter((at) => now - at < KNOCK_MS), now]

export const isShortcut = ({ code, ctrlKey, shiftKey }: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'shiftKey'>): boolean =>
  code === 'F9' || (code === 'KeyA' && ctrlKey && shiftKey)

function hasEntered(): boolean {
  if (import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(location.hostname)) return true
  try {
    return sessionStorage.getItem(KEY) === PIN
  } catch {
    return false
  }
}

/**
 * Opens by Ctrl+Shift+A or F9, by `?admin=1` in the address, or by five quick taps on anything that is marked
 * with `data-admin-door`: the title at home, the bar at the top of a match.
 */
export function useAdminAccess() {
  const [isOpen, setIsOpen] = useState(() => new URLSearchParams(location.search).get('admin') === '1')
  const [isUnlocked, setIsUnlocked] = useState(hasEntered)
  const knocks = useRef<number[]>([])

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isShortcut(event)) return
    event.preventDefault()
    if (!event.repeat) setIsOpen(!isOpen)
  })
  const onTap = useEffectEvent(({ target, timeStamp }: MouseEvent) => {
    if (!(target instanceof Element && target.closest('[data-admin-door]'))) return
    knocks.current = knock(knocks.current, timeStamp)
    if (knocks.current.length < KNOCKS) return
    knocks.current = []
    setIsOpen(true)
  })
  useEffect(() => {
    const [key, tap] = [(event: KeyboardEvent) => onKey(event), (event: MouseEvent) => onTap(event)]
    addEventListener('keydown', key)
    addEventListener('click', tap)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('click', tap)
    }
  }, [])

  return {
    isOpen,
    isUnlocked,
    close: () => setIsOpen(false),
    /** Returns whether the PIN was right. Asked for once per visit. */
    unlock: (pin: string): boolean => {
      if (pin !== PIN) return false
      setIsUnlocked(true)
      try {
        sessionStorage.setItem(KEY, PIN)
      } catch {
        // Then it is asked for again after a reload.
      }
      return true
    },
  }
}

export type AdminAccess = ReturnType<typeof useAdminAccess>
