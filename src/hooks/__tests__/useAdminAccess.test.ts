import { describe, expect, it } from 'vitest'
import { isShortcut, knock } from '../useAdminAccess'

describe('the ways in to the dashboard', () => {
  it('counts only the taps of the last two and a half seconds', () => {
    const tap = (times: number[]) => times.reduce(knock, [] as number[]).length
    expect(tap([0, 500, 1000, 1500, 2000])).toBe(5)
    expect(tap([0, 500, 1000, 1500, 2499])).toBe(5)
    expect(tap([0, 500, 1000, 1500, 2500])).toBe(4)
    expect(tap([0, 3000, 6000, 9000, 12_000])).toBe(1)
  })

  it('opens by F9 or Ctrl+Shift+A, and not by typing', () => {
    const key = (code: string, ctrlKey = false, shiftKey = false) => isShortcut({ code, ctrlKey, shiftKey })
    expect([key('F9'), key('KeyA', true, true)]).toEqual([true, true])
    expect([key('KeyA'), key('KeyA', true), key('KeyA', false, true), key('KeyS', true, true)]).toEqual([false, false, false, false])
  })
})
