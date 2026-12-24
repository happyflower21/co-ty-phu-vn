import { useEffect, useEffectEvent, useRef } from 'react'
import { callOut, playHops, playSound, setSoundOn, type Sound } from '../audio/soundEngine'
import type { GameEvent, GameState } from '../engine/types'
import type { NewsItem } from '../network/multiplayerGame'
import { DICE_MS } from '../network/pace'
import { walkKey, walkOf } from '../scene/layout'

/** From the moment that a house appears above its tile until it has come down on it. */
const FALL_MS = 430

/** What an event sounds like to one of the players, and how long after it is shown. */
export function soundsOf(event: GameEvent, myId: string | null): [sound: Sound, delayMs: number][] {
  switch (event.kind) {
    case 'ROLL':
      return [['DICE', -DICE_MS]]
    case 'GO':
    case 'JACKPOT':
    case 'SELL':
    case 'MORTGAGE':
      return [['COIN', 0]]
    case 'TAX':
    case 'UNMORTGAGE':
      return [['PAY', 0]]
    case 'RENT':
      return [[event.toId === myId ? 'COIN' : 'PAY', 0]]
    case 'CARD':
      return [['PAPER', 0], ...(event.amount ? [[event.amount > 0 ? 'COIN' : 'PAY', 700] as [Sound, number]] : [])]
    case 'BUY':
    case 'BUILD':
      return [['BUILD', FALL_MS]]
    case 'BUYOUT':
      return [['PAY', 0], ['BUILD', FALL_MS]]
    case 'JAIL':
      return [['WHISTLE', 0]]
    case 'START':
    case 'MONOPOLY':
      return [['CHIME', 0]]
    case 'TRADE':
      return [['PAPER', 0]]
    default:
      return []
  }
}

/** Plays along with what the board shows. */
export function useSoundtrack(news: NewsItem[], state: GameState, myId: string | null, isOn: boolean): void {
  useEffect(() => setSoundOn(isOn), [isOn])

  const lastHeard = useRef(0)
  useEffect(() => {
    for (const { id, event, showAt } of news) {
      if (id <= lastHeard.current) continue
      lastHeard.current = id
      const wait = showAt - Date.now()
      for (const [sound, delayMs] of soundsOf(event, myId)) playSound(sound, wait + delayMs)
      if (event.kind === 'ROLL') callOut(event.dice, wait)
    }
  }, [news, myId])

  const walk = walkKey(state)
  const playWalk = useEffectEvent(() => {
    const { tiles, hopMs, startMs } = walkOf(state)!
    playHops(tiles.length, hopMs, startMs)
  })
  useEffect(() => {
    if (walk !== null) playWalk()
  }, [walk])

  const isOver = state.phase === 'GAME_OVER'
  useEffect(() => {
    if (isOver) playSound('FANFARE', 400)
  }, [isOver])
}
