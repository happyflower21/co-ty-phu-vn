import type { ReactNode } from 'react'

/**
 * The wooden box around every screen outside of the game: a printed sheet in it, and a tray to show things on.
 * `isTrayIdle`: there is nothing to do on the tray, so on a phone held sideways, the lower part takes its place.
 */
export default function Box(props: Record<'top' | 'tray' | 'bottom', ReactNode> & { isTrayIdle?: boolean }) {
  const { top, tray, bottom, isTrayIdle = false } = props
  return (
    <div className="wood-rim p-2 roomy:p-4">
      <div className="wood-tray grid gap-3 p-2.5 roomy:gap-4 roomy:p-6 wide:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] wide:grid-rows-[auto_1fr] wide:gap-y-0 lg:grid-cols-[25rem_1fr] lg:gap-x-8">
        {/* One sheet beside the tray; on an upright phone two, with the tray between them. */}
        <div aria-hidden className="sheet col-start-1 row-span-2 row-start-1 hidden wide:block" />
        <div className="sheet px-5 pt-5 pb-5 roomy:px-8 roomy:pt-8 roomy:pb-7 wide:col-start-1 wide:row-start-1 wide:bg-transparent wide:pb-3 wide:shadow-none wide:outline-none">{top}</div>
        <div className={`lg:self-center wide:col-start-2 wide:row-span-2 wide:row-start-1 ${isTrayIdle ? 'tight:landscape:hidden' : ''}`}>{tray}</div>
        <div
          className={`sheet px-5 pt-5 pb-6 roomy:px-8 roomy:pt-7 roomy:pb-9 ${isTrayIdle ? 'tight:wide:col-start-2 tight:wide:row-span-2 tight:wide:row-start-1 roomy:wide:col-start-1 roomy:wide:row-start-2 roomy:wide:bg-transparent roomy:wide:pt-4 roomy:wide:shadow-none roomy:wide:outline-none' : 'wide:col-start-1 wide:row-start-2 wide:bg-transparent wide:pt-4 wide:shadow-none wide:outline-none'}`}
        >
          {bottom}
        </div>
      </div>
    </div>
  )
}
