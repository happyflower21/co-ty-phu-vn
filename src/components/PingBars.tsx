/** From one bar to three, by the round trip to the host in milliseconds. */
const pingGrade = (ms: number): { bars: 1 | 2 | 3; label: string } =>
  ms < 150 ? { bars: 3, label: 'tốt' } : ms < 350 ? { bars: 2, label: 'trung bình' } : { bars: 1, label: 'yếu' }

const INK = { 1: '#a8321f', 2: '#b9770e', 3: '#2f7d3b' }

/** How good the connection is, told by the number of bars as well as by their color. */
export default function PingBars({ ms, className }: { ms: number; className: string }) {
  const { bars, label } = pingGrade(ms)
  const text = `Kết nối ${label}, ${Math.round(ms)} ms`
  return (
    <svg viewBox="0 0 20 20" role="img" aria-label={text} className={className}>
      <title>{text}</title>
      <rect x="0.75" y="0.75" width="18.5" height="18.5" rx="5" fill="#fbf7ee" stroke="#a27a3a" strokeWidth="1.5" />
      {[5, 8.5, 12].map((height, i) => (
        <rect key={height} x={3.8 + i * 4.6} y={16 - height} width="3.2" height={height} rx="0.8" fill={i < bars ? INK[bars] : '#d6c7ae'} />
      ))}
    </svg>
  )
}
