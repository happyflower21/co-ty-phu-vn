import { useState } from 'react'

/** A setting of this browser, kept from visit to visit. The first choice counts until another one is made. */
export function useRemembered<T extends string>(name: string, choices: readonly T[]): [T, (choice: T) => void] {
  const key = `cotyphuvn:${name}`
  const [choice, setChoice] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key)
      return choices.find((known) => known === saved) ?? choices[0]
    } catch {
      return choices[0]
    }
  })
  const choose = (next: T) => {
    setChoice(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      // Then it only lasts until the page is closed.
    }
  }
  return [choice, choose]
}
