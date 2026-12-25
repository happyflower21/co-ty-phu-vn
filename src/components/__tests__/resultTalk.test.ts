import { describe, expect, it } from 'vitest'
import { newGame, own, setPlayer, SURVIVAL } from '../../engine/__tests__/helpers'
import { NO_TALLY } from '../../engine/chronicle'
import { statsOf, titlesOf } from '../resultTalk'

const table = own(own(newGame(3), 'a', [1, 3, 5]), 'b', [39])

describe('the end of a match', () => {
  it('counts what everybody has, and what they have done', () => {
    const tallies = { b: { rentIn: 750, rentOut: 40, built: 3, jailed: 2, doubles: 4, auctions: 1 } }
    const rows = statsOf(setPlayer(table, 'b', { cash: 1200 }), tallies).map(({ name, values }) => [name, values.a, values.b])
    expect(rows).toEqual([
      ['Tổng tài sản', expect.any(String), expect.any(String)],
      ['Tiền mặt còn lại', '2M', '1.2M'],
      ['Tiền thuê đã thu', '0k', '750k'],
      ['Tiền thuê đã trả', '0k', '40k'],
      ['Đất sở hữu', 3, 1],
      ['Công trình đã xây', 0, 3],
      ['Nhóm màu trọn', '1/3', '0/3'],
      ['Lần vào tù', 0, 2],
      ['Lần đổ đôi', 0, 4],
    ])
  })

  it('has no number of colors to reach when colors do not win', () => {
    const rows = statsOf({ ...table, rules: { ...table.rules, ...SURVIVAL } }, {})
    expect(rows.find(({ name }) => name === 'Nhóm màu trọn')!.values.a).toBe('1')
  })

  it('gives each title to one player, and none for what nobody has done', () => {
    const tallies = {
      a: { ...NO_TALLY, rentIn: 100, doubles: 2 },
      b: { ...NO_TALLY, rentIn: 300, doubles: 2, built: 1 },
      c: { ...NO_TALLY, auctions: 1, jailed: 3 },
    }
    expect(titlesOf({ ...table, winnerId: 'a' }, tallies)).toEqual({
      a: ['Trùm bất động sản', 'Thánh đổ đôi'], // as many doubles as B, but the better place
      b: ['Vua thu tiền thuê', 'Đại gia xây dựng'],
      c: ['Vua đấu giá', 'Khách quen nhà tù'],
    })
    expect(titlesOf(newGame(2), {})).toEqual({})
  })
})
