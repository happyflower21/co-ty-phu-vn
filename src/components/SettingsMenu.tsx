import { Diamond, SlidersHorizontal, Square, Volume2, VolumeX, ZoomIn, type LucideIcon } from 'lucide-react'
import type { SoundSettings } from '../hooks/useSound'
import type { CSSProperties } from 'react'
import type { View } from '../scene/stage'

const VIEWS: { name: View; label: string; Icon: LucideIcon }[] = [
  { name: 'diamond', label: 'Kim cương 3D', Icon: Diamond },
  { name: 'close', label: 'Cận bàn cờ', Icon: ZoomIn },
  { name: 'flat', label: 'Nhìn thẳng 2D', Icon: Square },
]

interface Props {
  sound: SoundSettings
  /** How the table looks, once there is one. */
  table?: {
    view: View
    onView: (view: View) => void
    switches: { label: string; hint?: string; isOn: boolean; onFlip: (isOn: boolean) => void }[]
  }
}

/** Two buttons: one opens everything that can be set, the other one mutes at once. */
export default function SettingsMenu({ sound, table }: Props) {
  return (
    <>
      <button type="button" popoverTarget="settings" title="Cài đặt" aria-label="Cài đặt" className="btn btn-switch">
        <SlidersHorizontal aria-hidden size={20} />
      </button>
      <div
        id="settings"
        popover="auto"
        className={`sheet fixed mx-auto w-max max-w-[calc(100vw-1rem)] gap-1 px-5 pt-6 pb-5 text-left text-ink open:grid sm:px-7 ${table ? 'inset-x-0 top-17 bottom-auto max-h-[calc(100dvh-4.75rem)] overflow-y-auto portrait:top-59 portrait:max-h-none portrait:min-[472px]:top-69' : 'inset-0 my-auto h-fit'}`}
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
        {table?.switches.map(({ label, hint, isOn, onFlip }) => (
          <label key={label} className="flex min-h-11 cursor-pointer items-center justify-between gap-6 leading-tight">
            <span>
              <span className="font-bold">{label}</span>
              {hint && <span className="block text-sm text-ink-soft">{hint}</span>}
            </span>
            <input type="checkbox" role="switch" className="switch" checked={isOn} onChange={(e) => onFlip(e.target.checked)} />
          </label>
        ))}
      </div>
      <button type="button" title="Âm thanh" aria-label="Âm thanh" aria-pressed={sound.isOn} className="btn btn-switch" onClick={sound.flip}>
        {sound.isOn ? <Volume2 aria-hidden size={20} /> : <VolumeX aria-hidden size={20} />}
      </button>
    </>
  )
}
