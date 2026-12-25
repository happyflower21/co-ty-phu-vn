import { expect, it } from 'vitest'
import { sealOf } from '../seal'

it('is SHA-256, for every length around the size of a block', async () => {
  const texts = ['', 'abc', 'đất nền Thủ Đức', ...[31, 32, 55, 56, 63, 64, 65, 200].map((length) => 'x'.repeat(length))]
  for (const text of texts) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    expect(sealOf(text)).toBe(hex)
  }
})
