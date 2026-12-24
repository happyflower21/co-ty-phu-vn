import { useId, type ReactNode } from 'react'
import type { Arena } from '../scene/print'

// The four tables as small drawings: the round tray seen from the front, with or without the board on it.

const EDGE = '#2f2018'

const tile = (
  <>
    <path d="M0 0h40v40H0z" fill="#ecdfc4" />
    {[[0, 0], [40, 0], [0, 40], [40, 40]].map(([x, y]) => (
      <g key={`${x} ${y}`}>
        <circle cx={x} cy={y} r="14.5" fill="#3f7d77" />
        <circle cx={x} cy={y} r="12" fill="#ecdfc4" />
        <circle cx={x} cy={y} r="10" fill="#a7432e" />
        <circle cx={x} cy={y} r="4.5" fill="#d69f49" />
      </g>
    ))}
    <path d="M20 4c5 6 5 10 0 16-5-6-5-10 0-16zM20 36c5-6 5-10 0-16-5 6-5 10 0 16zM4 20c6-5 10-5 16 0-6 5-10 5-16 0zM36 20c-6-5-10-5-16 0 6 5 10 5 16 0z" fill="#3f7d77" />
    <circle cx="20" cy="20" r="3.5" fill="#a7432e" />
  </>
)

const weave = (
  <>
    <path d="M0 0h28v40H0z" fill="#23212f" />
    <path d="M14 2l13 13-13 13L1 15z" fill="#b22a20" />
    <path d="M14 7l8 8-8 8-8-8z" fill="#f1e6cf" />
    <path d="M14 11l4 4-4 4-4-4z" fill="#23212f" />
    <path d="M0 33l7-4 7 4 7-4 7 4v4l-7-4-7 4-7-4-7 4z" fill="#e4a72f" />
    <path d="M0 38h28v2H0z" fill="#2f7a55" />
  </>
)

interface Look {
  rim: string
  top: string
  /** Repeated over the whole tray, which is seen at a slant. */
  pattern?: { width: number; height: number; drawing: ReactNode }
  frame: string
  /** Runs along the frame of the board. */
  band?: { color: string; dashes: string }
}

const LOOKS: Record<Arena, Look> = {
  OAK: { rim: '#5a1c12', top: '#7a2a1d', frame: '#c08a52' },
  CEMENT: {
    rim: '#7a4a2b',
    top: '#ecdfc4',
    pattern: { width: 40, height: 40, drawing: tile },
    frame: '#3f7d77',
    band: { color: '#ecdfc4', dashes: '5 5' },
  },
  CERAMIC: { rim: '#dfe6e1', top: '#f3f5f0', frame: '#f3f5f0', band: { color: '#1d4790', dashes: '7 3 2 3' } },
  BROCADE: {
    rim: '#4a2d1b',
    top: '#23212f',
    pattern: { width: 28, height: 40, drawing: weave },
    frame: '#b22a20',
    band: { color: '#e4a72f', dashes: '4 4' },
  },
}

/** Petals and rings of a big blue and white plate. */
const plate = (
  <g fill="none" stroke="#1d4790">
    <ellipse cx="160" cy="92" rx="136" ry="66" strokeWidth="3" />
    <ellipse cx="160" cy="92" rx="129" ry="62" strokeWidth="1.2" />
    {Array.from({ length: 22 }, (_, i) => {
      const angle = (i / 22) * Math.PI * 2
      return (
        <path
          key={i}
          d="M0 0c-10 6-10 18 0 26 10-8 10-20 0-26z"
          transform={`translate(${160 + Math.cos(angle) * 117} ${92 + Math.sin(angle) * 56}) scale(1 0.62) rotate(${(angle * 180) / Math.PI + 90})`}
          fill="#8fb0dc"
          strokeWidth="2.2"
        />
      )
    })}
    <ellipse cx="160" cy="92" rx="84" ry="40" strokeWidth="2.4" />
  </g>
)

/** Purely visual: whoever shows a table also names it in text. */
export default function ArenaFigure({ arena, hasBoard, className }: { arena: Arena; hasBoard?: boolean; className?: string }) {
  const id = useId()
  const { rim, top, pattern, frame, band } = LOOKS[arena]
  return (
    <svg viewBox="0 0 320 190" className={className} aria-hidden="true">
      <defs>
        {pattern && (
          <pattern
            id={`${id}top`}
            width={pattern.width}
            height={pattern.height}
            patternUnits="userSpaceOnUse"
            patternTransform="translate(160 92) scale(0.9 0.44) rotate(45)"
          >
            {pattern.drawing}
          </pattern>
        )}
        <filter id={`${id}blur`} x="-10%" y="-40%" width="120%" height="180%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>
      <ellipse cx="168" cy="116" rx="148" ry="66" fill="#1f1108" opacity="0.45" filter={`url(#${id}blur)`} />
      <path d="M8 92v10c0 42 68 74 152 74s152-32 152-74V92z" fill={rim} stroke={EDGE} strokeWidth="2" />
      <ellipse cx="160" cy="92" rx="152" ry="76" fill={rim} stroke={EDGE} strokeWidth="2" />
      <ellipse cx="160" cy="92" rx="147" ry="72.5" fill="none" stroke="#d2a75c" strokeWidth="3" />
      <ellipse cx="160" cy="92" rx="140" ry="68" fill={top} />
      {pattern && <ellipse cx="160" cy="92" rx="140" ry="68" fill={`url(#${id}top)`} />}
      {arena === 'CERAMIC' && plate}
      <ellipse cx="160" cy="92" rx="140" ry="68" fill="none" stroke="#d2a75c" strokeWidth="1.5" />
      {hasBoard && (
        <g strokeLinejoin="round">
          <path d="M160 34L278 90v9l-118 57L42 99v-9z" fill="#4a2d17" stroke={EDGE} strokeWidth="2" />
          <path d="M160 30L280 88 160 146 40 88z" fill={frame} stroke={EDGE} strokeWidth="2" />
          {band && <path d="M160 34L271 88l-111 54L49 88z" fill="none" stroke={band.color} strokeWidth="4" strokeDasharray={band.dashes} />}
          <path d="M160 40L259 88l-99 48L61 88z" fill="#fbf4e2" stroke="#b88a45" strokeWidth="1.5" />
          <path d="M160 59L220 88l-60 29-60-29z" fill="#79bdb4" stroke="#b88a45" strokeWidth="1.5" />
          {[['#8b5b3e', 134, 116], ['#86c1d3', 113, 106], ['#d5779b', 113, 70], ['#e2893a', 134, 60], ['#c53f30', 186, 60], ['#efc23f', 207, 70], ['#3f8f5b', 207, 106], ['#2b5799', 186, 116]].map(
            ([color, x, y]) => (
              <path key={color} d={`M${Number(x) - 9} ${y}l9-4.5 9 4.5-9 4.5z`} fill={String(color)} />
            ),
          )}
          <path d="M165 73c-7-4-17-2-16 4s13 8 15 14-1 10-10 12" fill="none" stroke="#8fae5a" strokeWidth="6" strokeLinecap="round" />
        </g>
      )}
    </svg>
  )
}
