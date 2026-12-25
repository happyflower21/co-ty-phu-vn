import { Diamond, SlidersHorizontal, Square, ZoomIn, type LucideIcon } from 'lucide-react'
import type { View } from '../scene/stage'

const VIEWS: { name: View; label: string; Icon: LucideIcon }[] = [
  { name: 'diamond', label: 'Kim cương 3D', Icon: Diamond },
  { name: 'close', label: 'Cận bàn cờ', Icon: ZoomIn },
  { name: 'flat', label: 'Nhìn thẳng 2D', Icon: Square },
]

interface Props {
  view: View
  onView: (view: View) => void
  switches: { label: string; hint?: string; isOn: boolean; onFlip: (isOn: boolean) => void }[]
}

/** Everything about how the table looks, folded away behind one button. */
export default function ViewMenu({ view, onView, switches }: Props) {
  return (
    <>
      <button type="button" popoverTarget="view-menu" title="Góc nhìn" aria-label="Góc nhìn" className="btn btn-switch">
        <SlidersHorizontal aria-hidden size={20} />
      </button>
      <div
        id="view-menu"
        popover="auto"
        className="sheet fixed inset-x-0 top-17 bottom-auto mx-auto w-max max-w-[calc(100vw-1rem)] gap-1 px-5 pt-6 pb-5 sm:px-7 text-ink open:grid portrait:top-59 portrait:min-[472px]:top-69"
      >
        <div role="group" aria-label="Góc nhìn" className="mb-1.5 flex gap-2">
          {VIEWS.map(({ name, label, Icon }) => (
            <button
              key={name}
              type="button"
              popoverTarget="view-menu"
              popoverTargetAction="hide"
              aria-pressed={view === name}
              className="btn btn-switch min-w-0 flex-auto flex-col gap-0.5 text-sm max-sm:px-1"
              onClick={() => onView(name)}
            >
              <Icon aria-hidden size={20} />
              {label}
            </button>
          ))}
        </div>
        {switches.map(({ label, hint, isOn, onFlip }) => (
          <label key={label} className="flex min-h-11 cursor-pointer items-center justify-between gap-6 leading-tight">
            <span>
              <span className="font-bold">{label}</span>
              {hint && <span className="block text-sm text-ink-soft">{hint}</span>}
            </span>
            <input type="checkbox" role="switch" className="switch" checked={isOn} onChange={(e) => onFlip(e.target.checked)} />
          </label>
        ))}
      </div>
    </>
  )
}
