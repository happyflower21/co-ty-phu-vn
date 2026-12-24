/** Filled green or hollow, so that it does not depend on seeing color. The words next to it say the same. */
export default function PresenceDot({ isOnline }: { isOnline: boolean }) {
  return (
    <span
      className={`mr-1.5 inline-block size-3 rounded-full border-2 ${isOnline ? 'border-leaf bg-leaf' : 'border-ink-soft'}`}
    />
  )
}
