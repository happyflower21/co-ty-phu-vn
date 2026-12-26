import { Diamond, SlidersHorizontal, Square, Volume2, VolumeX, ZoomIn, type LucideIcon } from 'lucide-react'
import type { Graphics } from '../hooks/useQuality'
import type { SoundSettings } from '../hooks/useSound'
import type { CSSProperties } from 'react'
import { QUALITIES, QUALITY_NAMES } from '../scene/quality'
import type { View } from '../scene/stage'

const VIEWS: { name: View; label: string; Icon: LucideIcon }[] = [
  { name: 'diamond', label: 'Kim cương 3D', Icon: Diamond },
  { name: 'close', label: 'Cận bàn cờ', Icon: ZoomIn },
  { name: 'flat', label: 'Nhìn thẳng 2D', Icon: Square },
]

export type BotSpeed = '1' | '2' | '3'
const SPEEDS: [BotSpeed, string][] = [
  ['1', 'Bình thường'],
  ['2', 'Nhanh'],
  ['3', 'Siêu nhanh'],
]

interface Props {
  sound: SoundSettings
  graphics: Graphics
  /** How the table looks, once there is one. */
  table?: {
    view: View
    onView: (view: View) => void
    /** How fast bots play, in a game against nobody else. */
    speed?: { value: BotSpeed; isOff: boolean; onPick: (speed: BotSpeed) => void }
    switches: { label: string; hint?: string; isOn: boolean; isOff?: boolean; onFlip: (isOn: boolean) => void }[]
  }
}

/** Two buttons: one opens everything that can be set, the other one mutes at once. */
export default function SettingsMenu({ sound, graphics, table }: Props) {
  return (
    <>
      <button type="button" popoverTarget="settings" title="Cài đặt" aria-label="Cài đặt" className="btn btn-switch">
        <SlidersHorizontal aria-hidden size={20} />
      </button>
      <div
        id="settings"
        popover="auto"
        className={`sheet fixed mx-auto w-max max-w-[calc(100vw-1rem)] gap-1 px-5 pt-6 pb-5 text-left text-ink open:grid sm:px-7 ${table ? 'inset-x-0 below-bar' : 'inset-0 my-auto h-fit'}`}
      >
        {table && (
          <div role="group" aria-label="Góc nhìn" className="mb-1.5 flex gap-2">
            {VIEWS.map(({ name, label, Icon }) => (
              <button
                key={name}
                type="button"
                popoverTarget="settings"
                popoverTargetAction="hide"
                aria-pressed={table.view === name}
                className="btn btn-switch min-w-0 flex-auto flex-col gap-0.5 text-sm max-sm:px-1"
                onClick={() => table.onView(name)}
              >
                <Icon aria-hidden size={20} />
                {label}
              </button>
            ))}
          </div>
        )}
        {table?.speed && (
          <div role="group" aria-label="Tốc độ bot" className="mb-1.5">
            <p className="mb-1.5 font-bold">Tốc độ bot</p>
            <div className="flex gap-2">
              {SPEEDS.map(([speed, label]) => (
                <button
                  key={speed}
                  type="button"
                  disabled={table.speed!.isOff}
                  aria-pressed={table.speed!.value === speed}
                  className="btn btn-switch min-w-0 flex-1 flex-col gap-0 text-sm max-sm:px-1"
                  onClick={() => table.speed!.onPick(speed)}
                >
                  <b className="text-base leading-none font-extrabold">x{speed}</b>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div role="group" aria-label="Chất lượng đồ họa" className="mb-1.5">
          <p className="mb-1.5 font-bold">Chất lượng đồ họa</p>
          <div className="flex gap-2">
            {QUALITIES.map((quality) => (
              <button
                key={quality}
                type="button"
                aria-pressed={graphics.quality === quality}
                className="btn btn-switch min-w-0 flex-1 text-sm max-sm:px-1"
                onClick={() => graphics.setQuality(quality)}
              >
                {QUALITY_NAMES[quality]}
              </button>
            ))}
          </div>
        </div>
        {sound.volumes.map(({ label, level, onChange }) => (
          <label key={label} className="flex min-h-11 items-center justify-between gap-6 leading-tight font-bold">
            {label}
            <input
              type="range"
              className="slider"
              style={{ '--level': `${level}%` } as CSSProperties}
              min={0}
              max={100}
              step={5}
              value={level}
              aria-valuetext={`${level}%`}
              disabled={!sound.isOn}
              onChange={(e) => onChange(e.target.value)}
            />
          </label>
        ))}
        {table?.switches.map(({ label, hint, isOn, isOff, onFlip }) => (
          <label key={label} className="flex min-h-11 cursor-pointer items-center justify-between gap-6 leading-tight">
            <span>
              <span className="font-bold">{label}</span>
              {hint && <span className="block text-sm text-ink-soft">{hint}</span>}
            </span>
            <input type="checkbox" role="switch" className="switch" checked={isOn} disabled={isOff} onChange={(e) => onFlip(e.target.checked)} />
          </label>
        ))}
      </div>
      <button type="button" title="Âm thanh" aria-label="Âm thanh" aria-pressed={sound.isOn} className="btn btn-switch" onClick={sound.flip}>
        {sound.isOn ? <Volume2 aria-hidden size={20} /> : <VolumeX aria-hidden size={20} />}
      </button>
    </>
  )
}
