import type { ReactNode } from 'react'

/** The wooden box around every screen outside of the game: a printed sheet in it, and a tray to show things on. */
export default function Box({ top, tray, bottom }: Record<'top' | 'tray' | 'bottom', ReactNode>) {
  return (
    <div className="wood-rim p-3 sm:p-4">
      <div className="wood-tray grid gap-4 p-3 sm:p-6 wide:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] wide:grid-rows-[auto_1fr] wide:gap-y-0 lg:grid-cols-[25rem_1fr] lg:gap-x-8">
        {/* One sheet beside the tray; on an upright phone two, with the tray between them. */}
        <div aria-hidden className="sheet col-start-1 row-span-2 row-start-1 hidden wide:block" />
        <div className="sheet px-6 pt-8 pb-7 sm:px-8 wide:col-start-1 wide:row-start-1 wide:bg-transparent wide:pb-3 wide:shadow-none wide:outline-none">{top}</div>
        <div className="lg:self-center wide:col-start-2 wide:row-span-2 wide:row-start-1">{tray}</div>
        <div className="sheet px-6 pt-7 pb-9 sm:px-8 wide:col-start-1 wide:row-start-2 wide:bg-transparent wide:pt-4 wide:shadow-none wide:outline-none">{bottom}</div>
      </div>
    </div>
  )
}
