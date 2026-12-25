import { useSecondsLeft } from '../hooks/useClock'

interface Props {
  endsAt: number | null
  /** Since when all clocks stand still, if they do. */
  stoppedAt: number | null
  /** The clock can hold more than there is to decide with, while the last move is still being shown. */
  max: number | undefined
  className?: string
  /** Around the number. */
  before?: string
  after?: string
}

/** On its own, because it renders anew every second. Shows nothing while no clock is running. */
export default function Countdown({ endsAt, stoppedAt, max = Infinity, className, before, after }: Props) {
  const seconds = useSecondsLeft(endsAt, stoppedAt)
  if (seconds === null) return null
  return (
    <span role="timer" className={`tabular-nums ${className ?? ''}`}>
      {before}
      {Math.min(seconds, max)}
      {after}
    </span>
  )
}
