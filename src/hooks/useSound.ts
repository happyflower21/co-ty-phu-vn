import { useEffect } from 'react'
import { playMusic, setLoudness, setTension, type Music } from '../audio/soundEngine'
import { useRemembered } from './useRemembered'

const LEVELS = Array.from({ length: 21 }, (_, i) => `${i * 5}`)

/** What this browser wants to hear, and the music of the screen it is on. */
export function useSound(track: Music | null, isTense: boolean) {
  const [power, setPower] = useRemembered('sound', ['ON', 'OFF'])
  const [music, setMusic] = useRemembered('music', ['50', ...LEVELS])
  const [effects, setEffects] = useRemembered('effects', ['100', ...LEVELS])
  const isOn = power === 'ON'
  useEffect(() => setLoudness(isOn ? { music: +music / 100, effects: +effects / 100 } : { music: 0, effects: 0 }), [isOn, music, effects])
  useEffect(() => playMusic(track), [track])
  useEffect(() => setTension(isTense), [isTense])
  return {
    isOn,
    flip: () => setPower(isOn ? 'OFF' : 'ON'),
    volumes: [
      { label: 'Nhạc nền (BGM)', level: music, onChange: setMusic },
      { label: 'Hiệu ứng (SFX)', level: effects, onChange: setEffects },
    ],
  }
}

export type SoundSettings = ReturnType<typeof useSound>
