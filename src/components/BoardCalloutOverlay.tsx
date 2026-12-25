import { useSyncExternalStore, type FocusEvent, type MouseEvent, type PointerEvent } from 'react'
import { BOARD } from '../engine/boardData'
import type { Callout, CalloutLook, Callouts } from '../scene/callouts'
import CraftIcon from './CraftIcon'

/** On a small screen, the tags are too small to hit the right one blindly. The same as `tight` in index.css. */
const TIGHT = '(width < 40rem) or (height < 35rem)'
/** A sale is final, so the second half of a double click must not sell the next floor as well. */
const REST_MS = 400

interface Props {
  callouts: Callouts
  isBlocked?: boolean
  /** Sells or pawns what the tag on this tile says. */
  onDeal?: (tile: number) => void
  /** The tile whose tag is pointed at. */
  onPoint?: (tile: number | null) => void
}

/** Everything written above the board. The scene moves it every frame, without React. */
export default function BoardCalloutOverlay({ callouts, isBlocked = false, onDeal, onPoint }: Props) {
  const shown = useSyncExternalStore(callouts.subscribe, callouts.list)
  return (
    <div className="pointer-events-none absolute inset-0 isolate overflow-hidden select-none">
      {shown.map((callout) => {
        const { look } = callout
        return look.kind === 'DEAL' ? (
          // The next price on the same tile takes over the button, along with the pointer or the focus on it.
          <PriceTag key={`tile ${look.tile}`} callout={callout} look={look} isBlocked={isBlocked} onDeal={onDeal} onPoint={onPoint} />
        ) : (
          <div key={callout.id} ref={callout.attach} aria-hidden className="absolute top-0 left-0 w-max opacity-0">
            <Notice look={look} />
          </div>
        )
      })}
    </div>
  )
}

let dealtAt = -Infinity

function PriceTag({ callout, look, isBlocked, onDeal, onPoint }: Omit<Props, 'callouts'> & { callout: Callout; look: CalloutLook & { kind: 'DEAL' } }) {
  const { tile, isSale, gain } = look
  const point = (tile: number | null) => ({ pointerType }: PointerEvent) => pointerType !== 'touch' && onPoint?.(tile)
  const deal = ({ currentTarget, timeStamp }: MouseEvent) => {
    // The first tap brings it up to where it can be read.
    if (!currentTarget.hasAttribute('data-raised') && matchMedia(TIGHT).matches) return onPoint?.(tile)
    if (timeStamp - dealtAt < REST_MS) return
    dealtAt = timeStamp
    onDeal?.(tile)
  }
  return (
    <button
      ref={callout.attach}
      type="button"
      disabled={isBlocked}
      aria-label={`${isSale ? 'Bán nhà ở' : 'Thế chấp'} ${BOARD[tile].name}, nhận ${gain.slice(1)}`}
      className="group/tag pointer-events-auto absolute top-0 left-0 w-max cursor-pointer opacity-0 outline-none"
      onClick={deal}
      onPointerEnter={point(tile)}
      onPointerLeave={point(null)}
      onFocus={({ currentTarget }: FocusEvent) => currentTarget.matches(':focus-visible') && onPoint?.(tile)}
      onBlur={() => onPoint?.(null)}
    >
      <span className="price-tag" style={{ animationDelay: `${(tile % 10) * 22}ms` }}>
        <span className="price-tag-tray">
          <CraftIcon name={isSale ? 'sell-house' : 'mortgage-seal'} className="size-9 tight:size-3.5 tight:group-data-raised/tag:size-9" />
        </span>
        <span className="flex flex-col tight:justify-center">
          <span
            className={`px-2 pt-[3px] pb-0.5 rounded-tr-[5px] text-xs leading-none font-extrabold tracking-wide text-paper uppercase tight:hidden tight:group-data-raised/tag:block ${isSale ? 'bg-terracotta' : 'bg-bronze'}`}
          >
            {isSale ? 'Bán nhà' : 'Thế chấp'}
          </span>
          <span className="flex flex-1 items-center justify-center gap-1 px-2 text-lg leading-none font-extrabold text-emerald tabular-nums tight:pr-1 tight:pl-0.5 tight:text-[13px] tight:group-data-raised/tag:py-1 tight:group-data-raised/tag:text-lg">
            {gain}
            <CraftIcon name="gold-coin" className="size-4.5 brightness-125 saturate-150 tight:hidden tight:group-data-raised/tag:block" />
          </span>
        </span>
      </span>
    </button>
  )
}

function Notice({ look }: { look: Exclude<CalloutLook, { kind: 'DEAL' }> }) {
  if (look.kind === 'LANDING') {
    return look.isPerilous ? (
      <span className="landing-stamp">
        <CraftIcon name="warning-pin" className="size-6 tight:size-5" />
        {look.text}
      </span>
    ) : (
      <span className="slip landing-note">
        <span className="size-3 flex-none rounded-full border border-ink/40 shadow-[inset_-1px_-1.5px_0_rgb(47_25_8/0.3)]" style={{ background: look.color }} />
        {look.text}
      </span>
    )
  }
  if (look.kind === 'GAIN') {
    return (
      <span className="die-cut mb-14 flex items-center gap-1.5 text-3xl text-emerald tight:mb-9 tight:text-2xl">
        {look.text}
        <CraftIcon name="gold-coin" className="size-7 brightness-125 saturate-150 tight:size-6" />
      </span>
    )
  }
  return (
    <span className={`die-cut block text-5xl whitespace-nowrap motion-safe:animate-spring-up tight:text-4xl ${look.isDouble ? 'text-brick' : 'text-ink'}`}>
      {look.sum}
      {look.isDouble && <span className="text-3xl tight:text-2xl"> · ĐỔ ĐÔI!</span>}
    </span>
  )
}
