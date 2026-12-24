const HALVES = ['left-0 origin-left', 'right-0 origin-right']

/** Hides the table while it is being laid, then opens. Everything behind it can be used right away. */
export default function Curtain({ isOpening = false, onOpen }: { isOpening?: boolean; onOpen?: () => void }) {
  return (
    <div className={`fixed inset-0 z-40 overflow-hidden ${isOpening ? 'pointer-events-none' : ''}`}>
      {HALVES.map((side) => (
        <div
          key={side}
          className={`curtain absolute inset-y-0 w-[50.2%] ${side} ${isOpening ? 'animate-gather motion-reduce:animate-fade-out' : ''}`}
          onAnimationEnd={onOpen}
        />
      ))}
      {!isOpening && (
        <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xl font-extrabold text-paper">Đang bày bàn cờ…</p>
      )}
    </div>
  )
}
