import { useId, useState, type ReactNode } from 'react'
import { dropIn } from '../assets/dropIns'
import type { Token } from '../engine/types'

// Six hand-drawn miniatures on one kind of round base. All of them share the light (upper left),
// the scale and the ground line, so they look like a set when they stand next to each other.

/** Across a rounded form, from its left edge to its right: edge, light, base, shade. */
const RAMPS = {
  copper: ['#c27745', '#f0b685', '#c4753f', '#99522a', '#74391b'],
  leaf: ['#ecd7a4', '#f8ebc6', '#e6cd95', '#c8a767', '#a98848'],
  red: ['#c4452f', '#ec8064', '#c9402c', '#9c2a1c', '#7a1d13'],
  enamel: ['#efe3c8', '#fffaec', '#f4e8cf', '#d8c6a2', '#b9a47c'],
  ceramic: ['#e9e3d3', '#ffffff', '#f6f1e4', '#d9d1be', '#b3a98f'],
  // Hard bands instead of a soft fade: that is what makes it metal.
  steel: ['#8f8e87', '#f4f3ee', '#ffffff', '#b7b6ae', '#8a8982', '#cfcec7', '#6d6c66'],
  brass: ['#9a7436', '#f1d592', '#d9b066', '#b18542', '#84602a', '#a98046'],
  bronze: ['#b98a45', '#ecca8a', '#bd8a3e', '#8a602a', '#5e3f1c'],
  wood: ['#b97b46', '#dda872', '#b3743f', '#8a5329', '#663a1a'],
  coffee: ['#6b3f22', '#8a5531', '#4d2a16', '#351b0d', '#26130a'],
} as const

type Paint = (ramp: keyof typeof RAMPS) => string

const FIGURES: Record<Token, (paint: Paint) => ReactNode> = {
  ROBOT: robot,
  CUB: cub,
  PHO: pho,
  PHIN: phin,
  DRAGON: dragon,
  CYCLO: cyclo,
}

interface Props {
  token: Token
  className?: string
}

/** Purely visual: whoever shows a figure also names it in text. A picture from public/avatars/ goes before the drawing. */
export default function TokenFigure({ token, className = '' }: Props) {
  const [broken, setBroken] = useState<string | null>(null)
  const file = `avatars/${token.toLowerCase()}`
  const url = dropIn(`${file}.webp`) ?? dropIn(`${file}.png`)
  if (!url || url === broken) return <DrawnFigure token={token} className={className} />
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      // A tight shadow where it touches the table: the picture itself comes without any ground.
      className={`aspect-160/190 object-contain object-bottom drop-shadow-[1px_2px_1.5px_rgb(47_25_8/0.4)] ${className}`}
      onError={() => setBroken(url)}
    />
  )
}

function DrawnFigure({ token, className }: Props) {
  const id = useId()
  const paint: Paint = (ramp) => `url(#${id}${ramp})`
  return (
    <svg viewBox="0 0 160 190" className={className} aria-hidden="true">
      <defs>
        {Object.entries(RAMPS).map(([name, colors]) => (
          <linearGradient key={name} id={id + name}>
            {colors.map((color, i) => (
              <stop key={i} offset={i / (colors.length - 1)} stopColor={color} />
            ))}
          </linearGradient>
        ))}
        <filter id={`${id}blur`} x="-20%" y="-100%" width="140%" height="300%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      {/* Base: brass ring around dark wood, sitting on its own contact shadow. */}
      <ellipse cx="90" cy="178" rx="58" ry="8" fill="#1f1108" opacity="0.5" filter={`url(#${id}blur)`} />
      <path d="M28 160v10c0 8 23 15 52 15s52-7 52-15v-10z" fill={paint('brass')} />
      <path d="M28 169c0 8 23 15 52 15s52-7 52-15v1c0 8-23 15-52 15s-52-7-52-15z" fill="#5a3f17" />
      <ellipse cx="80" cy="160" rx="52" ry="15" fill="#e9c884" />
      <ellipse cx="80" cy="160.5" rx="48" ry="13" fill="#4d2f17" />
      <ellipse cx="78" cy="159.5" rx="45" ry="11.5" fill="#6b4524" />
      <path d="M34 156c5-6 20-10.5 40-11" fill="none" stroke="#fff3d0" strokeWidth="1.4" strokeLinecap="round" />

      {FIGURES[token](paint)}
    </svg>
  )
}

/** Where a figure touches its base. */
const contact = (cx: number, rx: number, cy = 161) => (
  <ellipse cx={cx} cy={cy} rx={rx} ry={rx * 0.22} fill="#1f1108" opacity="0.5" />
)

/** A bent tube: one path drawn three times, the light running along its upper left. */
const tube = (d: string, width: number, [dark, base, light]: [string, string, string]) => (
  <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke={dark} strokeWidth={width} />
    <path d={d} stroke={base} strokeWidth={width * 0.68} transform="translate(-0.6 -0.7)" />
    <path d={d} stroke={light} strokeWidth={width * 0.22} transform={`translate(${-width * 0.16} ${-width * 0.18})`} />
  </g>
)

function robot(paint: Paint) {
  const copper: [string, string, string] = ['#74391b', '#bd6e3b', '#f0b685']
  return (
    <>
      {contact(84, 32)}
      {/* legs and feet */}
      <rect x="63" y="138" width="12" height="16" fill={paint('steel')} />
      <rect x="86" y="138" width="12" height="16" fill={paint('steel')} />
      <path d="M56 162c-1-9 5-13 13-13s13 4 12 13c-8 3-17 3-25 0z" fill={paint('copper')} />
      <path d="M81 162c-1-9 5-13 13-13s13 4 12 13c-8 3-17 3-25 0z" fill={paint('copper')} />
      {/* arm hanging down, arm waving */}
      {tube('M104 114c10 1 15 8 14 17', 10, copper)}
      <circle cx="118" cy="135" r="6.5" fill={paint('steel')} />
      {tube('M56 114c-11 1-18-5-19-15', 10, copper)}
      <path d="M36 101c-6-2-8-8-6-14l4 6 3-1 1-7c5 3 6 11 3 15-1 1-3 2-5 1z" fill={paint('steel')} />
      {/* body */}
      <path d="M61 104h38c8 0 11 5 11 12v12c0 10-8 15-17 15H67c-9 0-17-5-17-15v-12c0-7 3-12 11-12z" fill={paint('copper')} />
      <path d="M52 131c3 6 9 8 15 8h26c6 0 12-2 15-8-1 8-8 12-15 12H67c-7 0-14-4-15-12z" fill="#5f2d14" opacity="0.45" />
      <circle cx="80" cy="123" r="11.5" fill="#74391b" />
      <circle cx="79.5" cy="122.5" r="10.3" fill={paint('red')} />
      <path d="M79.5 115l1.8 5.2h5.5l-4.4 3.3 1.6 5.2-4.5-3.2-4.5 3.2 1.6-5.2-4.4-3.3h5.5z" fill="#f7d774" />
      {[[57, 111], [103, 111], [58, 135], [102, 135]].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <circle cx={x} cy={y} r="1.9" fill="#5f2d14" />
          <circle cx={x - 0.4} cy={y - 0.4} r="1.2" fill="#f3c49a" />
        </g>
      ))}
      {/* head */}
      <rect x="72" y="98" width="16" height="9" fill="#5f2d14" />
      <circle cx="51" cy="86" r="5.5" fill={paint('brass')} />
      <circle cx="109" cy="86" r="5.5" fill={paint('brass')} />
      <rect x="53" y="58" width="54" height="43" rx="15" fill={paint('copper')} />
      <rect x="60" y="77" width="40" height="19" rx="9.5" fill="#2b1a12" />
      <circle cx="70.5" cy="85.5" r="5.2" fill="#fbeec4" />
      <circle cx="89.5" cy="85.5" r="5.2" fill="#fbeec4" />
      <circle cx="71.5" cy="86" r="2.5" fill="#2b1a12" />
      <circle cx="90.5" cy="86" r="2.5" fill="#2b1a12" />
      <circle cx="70.5" cy="84.7" r="0.9" fill="#fff" />
      <circle cx="89.5" cy="84.7" r="0.9" fill="#fff" />
      <path d="M76 91.5c2.5 2 5.5 2 8 0" fill="none" stroke="#fbeec4" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M53 74c10 8 44 8 54 0v-8H53z" fill="#4a210d" opacity="0.45" />
      {/* hat, tied under the chin */}
      <path d="M56 70c0 20 8 34 24 35 16-1 24-15 24-35" fill="none" stroke="#a5301f" strokeWidth="2.4" />
      <path d="M26 62c13-9 40-33 54-47 14 14 41 38 54 47-6 9-29 13-54 13s-48-4-54-13z" fill={paint('leaf')} />
      <path d="M80 15c14 14 41 38 54 47-4 6-15 10-30 12 3-20-7-41-24-59z" fill="#94743a" opacity="0.42" />
      <path d="M80 15C66 29 39 53 26 62c3 4 9 7 17 9 4-20 18-40 37-56z" fill="#fffbe9" opacity="0.5" />
      <g fill="none" stroke="#94743a">
        <path d="M38 53c9 8 25 11 42 11s33-3 42-11M50 42c7 6 18 9 30 9s23-3 30-9M63 30c4 4 10 6 17 6s13-2 17-6" strokeWidth="1" />
        <path d="M80 15L56 73M80 15v60M80 15l24 58" strokeWidth="0.6" opacity="0.7" />
        <path d="M26 62c6 9 29 13 54 13s48-4 54-13" stroke="#7d5f2a" strokeWidth="1.8" />
      </g>
      <circle cx="80" cy="15" r="2.6" fill="#7d5f2a" />
    </>
  )
}

/** Wire wheel, seen from the side. */
function wheel(cx: number, cy: number, r: number, rim: string, spokes: number, spokeWidth: number) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#251c18" />
      <path d={`M${cx - r + 1.5} ${cy}a${r - 1.5} ${r - 1.5} 0 0 1 ${r - 1.5} ${-r + 1.5}`} fill="none" stroke="#7a6a60" strokeWidth="1" />
      <circle cx={cx} cy={cy} r={r * 0.78} fill={rim} />
      <circle cx={cx} cy={cy} r={r * 0.66} fill="#4b3727" />
      {Array.from({ length: spokes }, (_, i) => {
        const angle = (Math.PI * i) / spokes
        const [dx, dy] = [Math.cos(angle) * r * 0.68, Math.sin(angle) * r * 0.68]
        return (
          <line key={i} x1={cx - dx} y1={cy - dy} x2={cx + dx} y2={cy + dy} stroke={rim} strokeWidth={spokeWidth} />
        )
      })}
      <circle cx={cx} cy={cy} r={r * 0.24} fill={rim} />
      <circle cx={cx - 0.5} cy={cy - 0.5} r={r * 0.1} fill="#fff" opacity="0.7" />
    </g>
  )
}

function cub(paint: Paint) {
  return (
    <g transform="translate(6.5 12.8) scale(0.92)">
      {contact(48, 16)}
      {contact(116, 16)}
      {wheel(116, 139, 21, paint('steel'), 9, 0.7)}
      {wheel(44, 139, 21, paint('steel'), 9, 0.7)}
      {/* engine and exhaust */}
      <path d="M72 128h20l4 12-8 9H76l-8-9z" fill={paint('steel')} />
      <path d="M74 133h18M73 137h20M74 141h18" stroke="#5d5c57" strokeWidth="1" />
      {tube('M84 148c14 3 26 2 48-3', 6, ['#66655f', '#c9c8c0', '#ffffff'])}
      {/* rear: fender, side cover, rack */}
      <path d="M124 101l24-3M146 98l-7 17" fill="none" stroke="#8a8982" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M124 100l24-3" fill="none" stroke="#fff" strokeWidth="0.8" strokeLinecap="round" />
      <path d="M84 136c2-16 6-27 15-31h30c7 5 13 15 15 28l-6 1c-3-10-11-16-21-16-12 0-20 8-22 20z" fill={paint('red')} />
      <path d="M95 138c2-12 10-20 22-20 10 0 18 6 21 16l6-1c-1-4-2-8-4-11-6-6-14-9-23-9-14 0-24 9-27 25z" fill="#6f190f" opacity="0.5" />
      <path d="M97 109h20c1 4 0 7-3 9-7 0-13 3-17 8-4-4-4-12 0-17z" fill={paint('enamel')} />
      <path d="M101 114l9-1-6 5z" fill="#c89b54" />
      <path d="M140 118l6 1 1 6-5 0z" fill="#f0a03c" />
      {/* leg shield */}
      <path d="M57 84c10-3 18 1 20 10 3 14 6 27 15 36l-1 9c-3 2-10 2-13 0-13-12-21-32-21-55z" fill={paint('enamel')} />
      <path d="M57 84c5-1 9-1 12 1-2 18 4 38 17 55h-8c-13-12-21-33-21-56z" fill="#fffdf4" opacity="0.6" />
      <path d="M91 139c-9-10-15-24-17-41" fill="none" stroke="#9b865c" strokeWidth="1" />
      {/* fork and front fender */}
      <path d="M52 92h11l-12 46h-9z" fill={paint('red')} />
      <path d="M21 137c-1-16 10-26 25-25 11 1 18 7 21 17l-6 2c-3-7-8-11-16-11-10 0-17 7-17 17z" fill={paint('red')} />
      <path d="M27 122c4-5 10-8 17-8" fill="none" stroke="#ffd2c2" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="46.5" cy="139" r="3.2" fill={paint('steel')} />
      {/* seat */}
      <path d="M86 100c0-7 6-10 15-9 9 1 20-1 28 2 5 2 6 9 1 11-12 2-26 3-38 2-4 0-6-2-6-6z" fill="#33231c" />
      <path d="M89 97c2-4 7-4 13-3 8 1 18-1 25 1" fill="none" stroke="#8d7061" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M88 104c12 2 28 1 43-1" fill="none" stroke="#c9c8c0" strokeWidth="1" />
      {/* handlebar, mirror, headlight */}
      <path d="M64 74c1-7 4-11 8-14" fill="none" stroke="#6d6c66" strokeWidth="2" />
      <ellipse cx="76" cy="55" rx="8.5" ry="6" transform="rotate(-14 76 55)" fill="#5d5c57" />
      <ellipse cx="75.5" cy="54.5" rx="7" ry="4.7" transform="rotate(-14 75.5 54.5)" fill={paint('steel')} />
      {tube('M58 76c8-5 16-6 24-4', 5, ['#5d5c57', '#b7b6ae', '#fff'])}
      <path d="M76 69.5c4-1 9 0 12 2l-1 5c-4-1-8-2-12-1.5z" fill="#251c18" />
      <path d="M46 72c8-5 19-4 23 3 3 7 0 16-8 19-6 1-12-1-15-5z" fill={paint('red')} />
      <path d="M50 73c5-3 11-3 15 0" fill="none" stroke="#ffd2c2" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="46.5" cy="81" rx="6.5" ry="9.5" fill={paint('steel')} />
      <ellipse cx="45.5" cy="81" rx="4.9" ry="7.7" fill="#fdf0c4" />
      <path d="M43 77c0-2 1-3 2-4" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
    </g>
  )
}

function pho(paint: Paint) {
  return (
    <>
      {contact(82, 28)}
      <path d="M58 146h44l-4 15c-9 4-27 4-36 0z" fill={paint('ceramic')} />
      <path d="M61 157c9 4 29 4 38 0l-1 4c-9 4-27 4-36 0z" fill="#8f8569" opacity="0.5" />
      {/* bowl */}
      <path d="M20 92c1 33 23 56 44 59h32c21-3 43-26 44-59z" fill={paint('ceramic')} />
      <path d="M140 92c-1 33-23 56-44 59H80c26-8 44-29 48-53z" fill="#8f8569" opacity="0.28" />
      <path d="M29 108c3 14 10 25 19 32-5-9-9-20-10-31z" fill="#fff" opacity="0.9" />
      {/* cobalt painting: a double line under the rim and a lotus between waves */}
      <g fill="none" stroke="#2c5b8f" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 101c13 15 105 15 118 0" strokeWidth="2.6" />
        <path d="M23 107c14 14 100 14 114 0" strokeWidth="1" />
        <path d="M80 141c-7-3-9-10-4-19 2-2 3-4 4-6 1 2 2 4 4 6 5 9 3 16-4 19z" strokeWidth="1.7" fill="#2c5b8f" fillOpacity="0.3" />
        <path d="M80 141c-10 1-17-4-18-14 6 0 11 3 14 7M80 141c10 1 17-4 18-14-6 0-11 3-14 7" strokeWidth="1.7" fill="#2c5b8f" fillOpacity="0.16" />
        <path d="M80 141c-12 4-23 0-28-9 5-2 10-1 14 2M80 141c12 4 23 0 28-9-5-2-10-1-14 2" strokeWidth="1.4" />
        <path d="M35 122c3-3 7-3 9 0-3 0-4 2-3 4M125 122c-3-3-7-3-9 0 3 0 4 2 3 4" strokeWidth="1.5" />
      </g>
      {/* rim and broth */}
      <ellipse cx="80" cy="92" rx="60" ry="18" fill="#fffdf6" />
      <ellipse cx="80" cy="93" rx="55" ry="15" fill="#b9af97" />
      <ellipse cx="80" cy="95" rx="52" ry="13" fill="#a9632a" />
      <path d="M31 92c6-7 24-11 45-11-20 2-33 6-38 13-3 1-6 0-7-2z" fill="#7d4419" opacity="0.5" />
      <path d="M50 105c16 4 44 4 60-1" fill="none" stroke="#e9b365" strokeWidth="1.5" strokeLinecap="round" />
      {/* noodles */}
      <g fill="none" strokeLinecap="round">
        <path d="M40 97c4-10 22-15 34-10 9 4 6 13-4 14M46 101c8 4 22 3 28-3 5-6 16-8 26-5M58 88c12-4 28-3 36 3 6 5 0 11-10 12" stroke="#c9a96b" strokeWidth="4.6" />
        <path d="M40 96c4-10 22-15 34-10 9 4 6 13-4 14M46 100c8 4 22 3 28-3 5-6 16-8 26-5M58 87c12-4 28-3 36 3 6 5 0 11-10 12" stroke="#fff6df" strokeWidth="3" />
      </g>
      {/* beef, herbs, chilli */}
      <path d="M86 84c8-8 24-7 32 1 4 5 1 11-6 11-6-5-17-7-26-4-4-2-4-5 0-8z" fill="#8f3b2c" />
      <path d="M86 84c8-8 24-7 32 1-9-4-22-4-31 1z" fill="#d98d77" />
      <path d="M93 90c8-1 15 1 20 4" fill="none" stroke="#e8b3a1" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M72 78c7-6 18-6 23-1 1 5-3 9-9 10-4-4-9-6-14-5z" fill="#a44a38" />
      <path d="M72 78c7-6 18-6 23-1-7-2-16-1-23 2z" fill="#e3a08b" />
      <path d="M49 86c1-8 9-13 17-12 1 7-6 14-17 12z" fill="#3f7436" />
      <path d="M61 82c0-8 6-13 14-14 3 7-3 14-14 14z" fill="#5d9a49" />
      <path d="M50 85c5-3 9-6 15-10M62 81c3-4 7-8 12-12" fill="none" stroke="#cfe3a9" strokeWidth="0.9" />
      {[[52, 97], [66, 95], [84, 100], [103, 101], [78, 91]].map(([x, y]) => (
        <ellipse key={x} cx={x} cy={y} rx="3" ry="2" fill="#d9ecae" stroke="#5d9a49" strokeWidth="1.3" />
      ))}
      <path d="M112 97c4-2 9-1 11 1-2 3-7 4-11 2z" fill="#d23c25" />
      <path d="M113 98c3-1 6-1 8 0" stroke="#ffd0bd" strokeWidth="0.9" fill="none" />
      {/* chopsticks resting on the rim */}
      {tube('M96 91L151 43', 4.6, ['#54301a', '#a4672f', '#e6b77c'])}
      {tube('M104 95L157 51', 4.6, ['#54301a', '#a4672f', '#e6b77c'])}
      <path d="M139 54l5-4.4M146.5 60l5-4.2" stroke="#b63a26" strokeWidth="4.6" />
    </>
  )
}

function phin(paint: Paint) {
  return (
    <>
      {contact(83, 29)}
      {/* glass: condensed milk, coffee, ice */}
      <path d="M47 98l7 58c2 7 50 7 52 0l7-58z" fill="#dfe9e4" />
      <path d="M50 113l4 40c2 6 50 6 52 0l4-40c-12 5-48 5-60 0z" fill={paint('coffee')} />
      <path d="M52 134c8 4 14-2 24 1 12 4 20-3 32-1l-2 19c-2 6-50 6-52 0z" fill="#f3e2bf" />
      <path d="M52 134c8 4 14-2 24 1 12 4 20-3 32-1v4c-12-1-20 5-32 1-9-3-15 3-23 0z" fill="#b07a4a" />
      <path d="M92 138c6 0 10-2 15-2l-2 17c-1 3-9 5-18 5 4-6 5-13 5-20z" fill="#c9b184" opacity="0.6" />
      <ellipse cx="80" cy="113" rx="30" ry="6" fill="#7a4727" />
      <g stroke="#fff" strokeOpacity="0.65" strokeWidth="1">
        <path d="M58 110l12-3 6 9-3 10-13-1z" fill="#c99a71" fillOpacity="0.75" />
        <path d="M82 112l13-4 7 7-2 11-14 1z" fill="#b98760" fillOpacity="0.75" />
        <path d="M70 119l10-3 6 8-5 8-11-3z" fill="#a8764f" fillOpacity="0.7" />
      </g>
      <path d="M54 153c2 7 50 7 52 0l-.500 4c-2 7-49 7-51 0z" fill="#c6d6cf" />
      <path d="M47 98l7 58" stroke="#fff" strokeWidth="1.6" fill="none" />
      <path d="M113 98l-7 58" stroke="#8aa199" strokeWidth="1.4" fill="none" />
      <path d="M55 104l5 46" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" opacity="0.6" />
      <path d="M102 106l-3 26" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
      <ellipse cx="80" cy="98" rx="33" ry="7.5" fill="#b9cac3" stroke="#f6fbf8" strokeWidth="1.6" />
      {/* filter: plate, cup with ears, lid with knob */}
      <path d="M36 92v3c0 6 20 11 44 11s44-5 44-11v-3z" fill={paint('steel')} />
      <ellipse cx="80" cy="92" rx="44" ry="10" fill="#e9e8e2" />
      <ellipse cx="80" cy="92.5" rx="38" ry="7.8" fill="#a9a8a0" />
      <path d="M42 92c5-5 20-8 38-8" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
      {tube('M57 62c-12-3-14 16 1 16', 4.2, ['#66655f', '#c9c8c0', '#fff'])}
      {tube('M103 62c12-3 14 16-1 16', 4.2, ['#5d5c57', '#a9a8a0', '#ecebe5'])}
      <path d="M55 50l3 40c3 6 41 6 44 0l3-40z" fill={paint('steel')} />
      <path d="M56.5 82c5 5 42 5 47 0M55.5 58c6 5 43 5 49 0" fill="none" stroke="#6d6c66" strokeWidth="1.2" />
      <path d="M56.5 83.5c5 5 42 5 47 0M55.5 59.5c6 5 43 5 49 0" fill="none" stroke="#fff" strokeWidth="0.9" opacity="0.8" />
      <path d="M52 50v2c0 5 13 8 28 8s28-3 28-8v-2z" fill={paint('steel')} />
      <path d="M52 50c1-11 14-17 28-17s27 6 28 17c-4 9-52 9-56 0z" fill={paint('steel')} />
      <path d="M60 44c4-5 10-7 17-8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M52 50c4 9 52 9 56 0" fill="none" stroke="#6d6c66" strokeWidth="1" />
      <rect x="76.5" y="26" width="7" height="8" fill="#6d6c66" />
      <ellipse cx="80" cy="23" rx="8" ry="6" fill="#2f211a" />
      <path d="M75 21c1-2 3-3 5-3" fill="none" stroke="#a48d7d" strokeWidth="1.6" strokeLinecap="round" />
    </>
  )
}

function dragon(paint: Paint) {
  const bronze: [string, string, string] = ['#5b3d1a', '#b4833b', '#f0d194']
  return (
    <>
      {contact(84, 36)}
      {/* tail, curling up behind */}
      {tube('M96 152c26 6 44-8 41-28-2-14-19-17-23-6-2 7 4 12 9 9', 13, bronze)}
      <path d="M121 119c-6-9-3-19 6-25-1 6 1 9 5 11 1-5 4-8 8-9-2 6 1 10 1 16-1 9-13 14-20 7z" fill="#5d8f7b" />
      <path d="M125 113c-2-5-1-10 2-14 0 5 2 8 5 10" fill="none" stroke="#b9d8c6" strokeWidth="1.4" strokeLinecap="round" />
      {/* mane */}
      <path d="M92 46c13-3 25 2 31 12-6-1-10 0-13 2 9 2 15 9 16 18-6-3-11-3-14-1 6 5 8 12 6 19-9 6-20 6-28-1z" fill="#4c7866" />
      <path d="M95 50c9-1 17 1 23 6-8-1-14 1-18 4 10 1 18 6 21 13-8-3-15-2-20 1 6 4 10 9 11 16" fill="none" stroke="#a5ccb8" strokeWidth="1.6" strokeLinecap="round" />
      {/* body */}
      <path d="M54 158c-6-19-1-45 14-56h24c16 10 22 36 15 56-12 5-41 5-53 0z" fill={paint('bronze')} />
      <path d="M61 158c-3-17-1-35 8-47h16c7 11 9 30 6 48-9 2-22 2-30-1z" fill="#efdca4" />
      <path d="M64 121c7 3 16 3 23 0M61 131c9 3 20 3 29 0M60 141c9 3 22 3 32 0M60 151c10 3 22 3 32 0" fill="none" stroke="#a98b45" strokeWidth="1.5" />
      <path d="M99 118c3-1 5 0 6 2M101 128c3-1 5 0 6 2M101 138c3-1 5 0 6 2" fill="none" stroke="#4a3a15" strokeWidth="1.4" strokeLinecap="round" />
      {/* feet */}
      <path d="M44 162c-3-9 4-15 13-14 8 1 12 7 10 14-7 3-16 3-23 0z" fill={paint('bronze')} />
      <path d="M85 162c-3-9 4-15 13-14 8 1 12 7 10 14-7 3-16 3-23 0z" fill={paint('bronze')} />
      <path d="M50 162v-4M56 163v-4M62 162v-4M91 162v-4M97 163v-4M103 162v-4" stroke="#fff0c2" strokeWidth="2" strokeLinecap="round" />
      {/* horns */}
      {tube('M60 48c-3-9-9-14-10-23M54 36c-5-1-9-4-10-9', 6, ['#8a6a2c', '#dcbf78', '#fff3cf'])}
      {tube('M88 46c3-9 9-13 10-22M94 35c5-1 9-4 11-9', 6, ['#8a6a2c', '#dcbf78', '#fff3cf'])}
      {/* head */}
      <path d="M47 58c-9-6-19-6-25 0 6 2 8 10 20 14z" fill={paint('bronze')} />
      <path d="M44 61c-6-3-11-3-15-1 4 2 6 6 13 8z" fill="#6f4a20" />
      <path d="M41 70c0-17 14-28 33-28s33 11 33 28c0 20-13 32-33 32S41 90 41 70z" fill={paint('bronze')} />
      <path d="M52 52c6-5 14-7 22-7" fill="none" stroke="#fff3cf" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M69 44c1 5 3 7 6 7s5-2 6-7c-4-1-8-1-12 0z" fill="#5d8f7b" />
      <path d="M46 88c2-9 13-13 25-13s22 4 24 13c0 9-10 15-24 15s-26-6-25-15z" fill="#d9bc72" />
      <path d="M49 85c4-6 12-8 21-8" fill="none" stroke="#fff3cf" strokeWidth="2.2" strokeLinecap="round" />
      <ellipse cx="62" cy="83" rx="2.6" ry="1.9" fill="#4a3a15" />
      <ellipse cx="79" cy="83" rx="2.6" ry="1.9" fill="#4a3a15" />
      <path d="M53 91c8 7 27 7 36-1" fill="none" stroke="#4a3a15" strokeWidth="2" strokeLinecap="round" />
      <path d="M59 94l2 5 3-4zM80 95l3 4 2-6z" fill="#fffaf0" />
      <circle cx="57" cy="66" r="8.5" fill="#fffaf0" />
      <circle cx="87" cy="66" r="8.5" fill="#fffaf0" />
      <circle cx="58.5" cy="67" r="5" fill="#33230f" />
      <circle cx="85.5" cy="67" r="5" fill="#33230f" />
      <circle cx="56.7" cy="65" r="1.8" fill="#fff" />
      <circle cx="83.7" cy="65" r="1.8" fill="#fff" />
      <path d="M46 57c5-5 13-6 19-2M98 57c-5-5-13-6-19-2" fill="none" stroke="#4c7866" strokeWidth="4" strokeLinecap="round" />
      {/* whiskers */}
      <path d="M48 90c-10-2-19 2-24 11-2 4-7 4-8 0M94 89c8-1 13 3 16 9" fill="none" stroke="#dcbf78" strokeWidth="2.2" strokeLinecap="round" />
      {/* pearl between the paws */}
      <circle cx="75" cy="124" r="12.5" fill={paint('red')} />
      <circle cx="75" cy="124" r="12.5" fill="none" stroke="#7a1d13" strokeWidth="0.8" />
      <path d="M67 119c2-4 5-5 9-5" fill="none" stroke="#ffd9cb" strokeWidth="2.6" strokeLinecap="round" />
      {tube('M52 114c-2 9 3 15 11 16', 9.5, bronze)}
      {tube('M99 113c3 9-3 16-11 17', 9.5, bronze)}
      <path d="M63 127l5-1M64 131l5 0M88 127l-5-1M87 131l-5 0" stroke="#fff0c2" strokeWidth="2" strokeLinecap="round" />
    </>
  )
}

function cyclo(paint: Paint) {
  const wood: [string, string, string] = ['#54301a', '#b3743f', '#e8b984']
  return (
    <g transform="translate(9 16) scale(0.9)">
      {contact(48, 18)}
      {contact(115, 15)}
      {/* rear: wheel, frame, saddle, chainwheel */}
      {wheel(115, 139, 20, '#d8a066', 4, 2.6)}
      {tube('M84 120l31 19M115 139l-7-36M84 128c8 10 18 13 31 11', 4.8, wood)}
      <path d="M97 100c2-6 9-7 17-6 6 0 10-2 14 0 3 3 0 8-6 8-9 1-16 2-21 2-3 0-5-2-4-4z" fill="#33231c" />
      <path d="M101 98c4-3 13-2 20-2" fill="none" stroke="#9a7b6a" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="93" cy="138" r="6" fill={paint('brass')} />
      <circle cx="93" cy="138" r="2" fill="#4d2f17" />
      {tube('M93 138l6 9', 3, ['#54301a', '#8a8982', '#fff'])}
      <rect x="95" y="146" width="10" height="3.6" rx="1.5" fill="#251c18" />
      {wheel(63, 135, 19, '#b98350', 4, 2.4)}
      {/* seat: back, cushions, box */}
      <path d="M88 78h10l-5 46h-11z" fill={paint('wood')} />
      <path d="M72 78h18c-3 12-5 24-5 38H68c0-14 1-26 4-38z" fill={paint('red')} />
      <path d="M36 112c-1-7 3-10 10-10h34c4 0 6 2 6 6v8H36z" fill={paint('red')} />
      <path d="M41 107c2-2 5-2 9-2h24" fill="none" stroke="#ffc9b8" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M52 105v10M66 105v10" stroke="#7a1d13" strokeWidth="1.1" />
      <path d="M31 114h58c4 0 5 3 4 6l-2 8H40c-6 0-10-7-9-14z" fill={paint('wood')} />
      <path d="M32 116.5h60" stroke="#f3cfa2" strokeWidth="1.6" />
      <path d="M42 119v8M54 119v8M66 119v8M78 119v8" stroke="#663a1a" strokeWidth="1" opacity="0.7" />
      {/* foot board, armrest, near front wheel */}
      {tube('M36 126c-7 4-10 8-11 15', 5, wood)}
      <path d="M12 142l24-2 3 5-25 3c-3 0-4-5-2-6z" fill={paint('wood')} />
      {tube('M88 95c-14-3-32-3-42 0-6 2-9 9-8 18', 5, wood)}
      {wheel(48, 139, 21, '#d8a066', 4, 2.8)}
      {/* hood, unfolded from a hinge behind the seat */}
      <path d="M90 90L20 62q-1-18 12-29z" fill="#5a9c90" />
      <path d="M90 90L32 33q10-14 28-15z" fill="#74b3a6" />
      <path d="M90 90L60 18q17-3 29 7z" fill="#5a9c90" />
      <path d="M90 90L89 25q13 8 15 23z" fill="#3f7f74" />
      <path d="M90 90l14-42q3 16-3 31z" fill="#2c625a" />
      <path d="M90 90L32 33M90 90L60 18M90 90l-1-65M90 90l14-42" fill="none" stroke="#1f4f48" strokeWidth="1.4" />
      <path d="M25 45c3-4 5-7 8-9M39 29c5-4 11-7 18-8" fill="none" stroke="#d4ebe3" strokeWidth="2" strokeLinecap="round" />
      <path d="M90 90L20 62" stroke="#8c6a3c" strokeWidth="5" strokeLinecap="round" />
      <path d="M89 89L20 61.5" stroke="#f3e2bf" strokeWidth="3" strokeLinecap="round" />
      <circle cx="90" cy="90" r="4.5" fill={paint('brass')} />
      {/* the driver steers by the back of the seat */}
      {tube('M96 86c7-2 12 0 16 4', 4.5, ['#5d5c57', '#b7b6ae', '#fff'])}
      <path d="M108 87l7 7" stroke="#251c18" strokeWidth="5.5" strokeLinecap="round" />
    </g>
  )
}
