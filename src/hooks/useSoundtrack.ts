import { useEffect, useEffectEvent, useRef } from 'react'
import { callOut, playHops, playSound, type Sound } from '../audio/soundEngine'
import type { DiceSet, GameEvent, GameState } from '../engine/types'
import type { NewsItem } from '../network/multiplayerGame'
import { DICE_MS, SKIPPING_RATE } from '../network/pace'
import { walkKey, walkOf } from '../scene/layout'

/** From the moment that a house appears above its tile until it has come down on it. */
const FALL_MS = 430

/**
 * What an event sounds like to one of the players, and how long after it is shown, at the usual speed.
 * `set`: the dice of whoever it is about.
 */
export function soundsOf(event: GameEvent, myId: string | null, set: DiceSet): [sound: Sound, delayMs: number][] {
  switch (event.kind) {
    case 'ROLL': {
      const [a, b] = event.dice
      const isFeast = set === 'DRAGON' && (a === b || a + b >= 10)
      return [
        [`DICE_${set}`, -DICE_MS],
        ...(a === b ? [['BELL', 0] as [Sound, number]] : []),
        ...(isFeast ? [['DRUM', 0] as [Sound, number]] : []),
      ]
    }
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
    case 'MONOPOLY':
      return [['CHIME', 0]]
    case 'BANKRUPT':
      return [['RUIN', 0]]
    case 'TRADE':
      return [['PAPER', 0]]
    default:
      return []
  }
}

/** Plays along with what the board shows. */
export function useSoundtrack(news: NewsItem[], state: GameState, myId: string | null, rate: number): void {
  const lastHeard = useRef(0)
  const callOff = useRef(() => {})
  useEffect(() => () => callOff.current(), [])
  const play = useEffectEvent(({ event, showAt, rate }: NewsItem) => {
    // Nobody wants to listen to what they have chosen not to see.
    if (rate >= SKIPPING_RATE) return
    const wait = showAt - Date.now()
    const { dice } = state.players.find(({ id }) => id === event.playerId)!
    for (const [sound, delayMs] of soundsOf(event, myId, dice)) playSound(sound, wait + delayMs / rate, rate)
    if (event.kind === 'ROLL') callOff.current = callOut(event.dice, wait)
  })
  useEffect(() => {
    for (const item of news) {
      if (item.id <= lastHeard.current) continue
      lastHeard.current = item.id
      play(item)
    }
  }, [news])

  const walk = walkKey(state)
  const playWalk = useEffectEvent(() => {
    const { tiles, hopMs, startMs } = walkOf(state)!
    if (rate < SKIPPING_RATE) playHops(tiles.length, hopMs / rate, startMs / rate)
  })
  useEffect(() => {
    if (walk !== null) playWalk()
  }, [walk])
}
