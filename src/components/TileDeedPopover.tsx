import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { BOARD, deedAt } from '../engine/boardData'
import { isMonopoly } from '../engine/reducer'
import type { GameState } from '../engine/types'
import { inkOf, money } from '../scene/print'
import { rentRows, tileFacts } from './tableTalk'

interface Props {
  state: GameState
  myId: string
  tile: number
  onClose: () => void
  /** What the player can do with the tile. */
  children: ReactNode
}

/** Sổ Đỏ: what is printed on the deed of a tile, and how things stand with it. */
export default function TileDeedPopover({ state, myId, tile, onClose, children }: Props) {
  const isDeed = state.properties[tile] !== undefined
  const deed = isDeed ? deedAt(tile) : null
  return (
    // A phone held sideways is too low for one column.
    <article
      aria-labelledby="deed"
      className="sheet relative grid gap-2 px-5 pt-4 pb-5 landscape:max-lg:gap-x-5 landscape:max-lg:has-[table]:grid-cols-[minmax(7rem,1fr)_minmax(0,12.5rem)]"
    >
      {deed && (
        <span
          aria-hidden
          className="col-span-full h-3 rounded-sm border-[1.5px] border-ink"
          style={{ background: inkOf(tile) }}
        />
      )}
      <h2 id="deed" className="col-span-full pr-8 text-lg leading-tight font-extrabold">
        {BOARD[tile].name}
      </h2>
      <button
        type="button"
        aria-label="Đóng"
        className={`absolute right-2.5 grid size-11 cursor-pointer place-items-center rounded-md ${deed ? 'top-7' : 'top-2.5'}`}
        onClick={onClose}
      >
        <X aria-hidden size={20} />
      </button>
      <p className="leading-snug">{tileFacts(state, myId, tile)}</p>
      {deed && (
        <table className="w-full self-start landscape:max-lg:col-start-2 landscape:max-lg:row-span-3 landscape:max-lg:row-start-3">
          <caption className="sr-only">Tiền thuê</caption>
          <tbody>
            {rentRows(state, tile).map(({ label, rent, isCurrent }) => (
              <tr key={label} aria-current={isCurrent} className="border-t border-print aria-[current=true]:bg-river-deep">
                <th scope="row" className={`px-1 py-1 text-left text-[15px] low:py-0.5 ${isCurrent ? 'font-extrabold' : 'font-medium'}`}>
                  {label}
                </th>
                <td className="px-1 py-1 text-right font-extrabold tabular-nums low:py-0.5">{rent}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {deed?.kind === 'STREET' && (
        // A low screen has no room for it, and the buttons name the price that counts.
        <p className="text-sm leading-snug text-ink-soft landscape:max-lg:hidden low:hidden">
          {isMonopoly(state, tile) && 'Độc quyền nên tiền thuê đã nhân đôi. '}
          Giá xây từng cấp {deed.buildCosts.map(money).join(', ')}.
        </p>
      )}
      {children}
    </article>
  )
}
