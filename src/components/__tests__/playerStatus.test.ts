import { describe, expect, it } from 'vitest'
import { edit, newGame, own, setPlayer } from '../../engine/__tests__/helpers'
import type { GameState } from '../../engine/types'
import type { Standing } from '../playerStatus'
import { statusesOf } from '../playerStatus'

/** "a" is about to roll. */
const fresh = newGame(3)
const chips = (state: GameState, id = 'a', presence: Standing | null = null) =>
  statusesOf(state, id, presence).map(({ icon, label }) => (label ? `${icon} ${label}` : icon))
const textOf = (state: GameState, id = 'a', presence: Standing | null = null) => statusesOf(state, id, presence)[0].text

describe('the badges on the card of a player', () => {
  it('has none to begin with, nor for somebody who is out', () => {
    expect(chips(fresh)).toEqual([])
    expect(chips(fresh, 'a', 'ONLINE')).toEqual([])
    const out = setPlayer(own(fresh, 'a', [1], { festivalUntil: 99 }), 'a', { bankrupt: true, jailCards: ['CHANCE-9'] })
    expect(chips(out, 'a', 'OFFLINE')).toEqual([])
  })

  it('counts the turns in jail, the last of which has to be paid for', () => {
    const jailed = [0, 1, 2].map((jailTurns) => setPlayer(fresh, 'b', { inJail: true, jailTurns, position: 10 }))
    expect(jailed.map((state) => chips(state, 'b'))).toEqual([['JAIL Tù 1/3'], ['JAIL Tù 2/3'], ['JAIL Tù 3/3']])
    expect(textOf(jailed[1], 'b')).toBe('Đang ở Trong Tù, lượt 2/3. Đổ đôi, nộp 100k hoặc dùng Giấy Thoát Tù để ra.')
    expect(textOf(jailed[2], 'b')).toBe('Đang ở Trong Tù, lượt 3/3. Lần này không đổ được đôi thì phải nộp 100k.')
  })

  it('shows the way out of jail, and how many of them', () => {
    const one = setPlayer(fresh, 'a', { jailCards: ['CHANCE-9'] })
    expect(chips(one)).toEqual(['JAIL_CARD'])
    expect(textOf(one)).toBe('Giấy Thoát Tù — Dùng để ra tù miễn phí')
    const two = setPlayer(fresh, 'a', { jailCards: ['CHANCE-9', 'FORTUNE-9'] })
    expect([chips(two), textOf(two)]).toEqual([['JAIL_CARD ×2'], '2 Giấy Thoát Tù — Dùng để ra tù miễn phí'])
  })

  it('names the tile of a festival or a blackout, for as long as it lasts', () => {
    const { turn } = fresh
    const lit = own(fresh, 'a', [13], { festivalUntil: turn + 6 })
    expect(chips(lit)).toEqual(['FESTIVAL'])
    expect(chips(lit, 'b')).toEqual([])
    expect(textOf(lit)).toBe('Lễ Hội: Hội An (còn 6 lượt) đang được nhân đôi tiền thuê.')
    const dark = own(lit, 'b', [1, 39], { blackoutUntil: turn })
    expect(chips(dark, 'b')).toEqual(['BLACKOUT ×2'])
    expect(textOf(dark, 'b')).toBe('Cúp Điện: Lào Cai (lượt cuối), Landmark 81 (lượt cuối) không thu được tiền thuê.')
    expect(chips(edit(dark, (s) => void s.turn++), 'b')).toEqual([])
  })

  it('warns of the third double, but only while it can still come', () => {
    const rolled = (doublesCount: number, canRoll: boolean) => edit(fresh, (s) => void Object.assign(s, { doublesCount, canRoll }))
    expect(statusesOf(rolled(1, true), 'a', null)).toEqual([
      { icon: 'DOUBLES', label: '×1', text: 'Vừa đổ đôi nên được đổ thêm lần nữa.' },
    ])
    expect(statusesOf(rolled(2, true), 'a', null)).toEqual([
      { icon: 'DOUBLES', label: '×2', text: 'Cảnh báo: Đổ đôi lần 3 sẽ vào tù!', tone: 'ALARM' },
    ])
    expect(chips(rolled(2, true), 'b')).toEqual([])
    expect(chips(rolled(2, false))).toEqual([])
    // On somebody's birthday, the others may have to raise money first. The next roll is still not theirs.
    const debts = [{ debtorId: 'b', creditorId: 'a', amount: 50 }]
    const waiting = edit(setPlayer(rolled(1, true), 'b', { cash: 0 }), (s) => void Object.assign(s, { phase: 'DEBT_RESOLUTION', debts }))
    expect([chips(waiting), chips(waiting, 'b')]).toEqual([['DOUBLES ×1'], ['DEBT']])
  })

  it('raises the alarm while a debt is larger than the cash', () => {
    const debts = [{ debtorId: 'a', creditorId: 'b', amount: 300 }]
    const owing = edit(setPlayer(fresh, 'a', { cash: 299 }), (s) => void Object.assign(s, { phase: 'DEBT_RESOLUTION', debts }))
    expect(statusesOf(owing, 'a', null)).toEqual([
      { icon: 'DEBT', text: 'Đang thiếu tiền — Cần bán nhà/thế chấp để trả 300k.', tone: 'ALARM' },
    ])
    expect(chips(owing, 'b')).toEqual([])
    expect(chips(setPlayer(owing, 'a', { cash: 300 }))).toEqual([])
  })

  it('tells who has lost the connection, with the most urgent badge first', () => {
    expect(textOf(fresh, 'b', 'OFFLINE')).toBe('Đang kết nối lại. Chỗ vẫn được giữ, đợi lâu quá thì bot chơi thay.')
    expect(textOf(fresh, 'b', 'STAND_IN')).toBe('Bot đang chơi thay. Người chơi vào lại là được chơi tiếp ngay.')
    expect(textOf(fresh, 'b', 'MISSING')).toBe('Mất kết nối. Ván đang tạm dừng để đợi chủ phòng.')
    const all = setPlayer(own(own(fresh, 'b', [1], { festivalUntil: 99 }), 'b', [3], { blackoutUntil: 99 }), 'b', {
      inJail: true,
      jailCards: ['CHANCE-9'],
    })
    expect(chips(all, 'b', 'OFFLINE')).toEqual(['OFFLINE', 'JAIL Tù 1/3', 'JAIL_CARD', 'FESTIVAL', 'BLACKOUT'])
  })
})
