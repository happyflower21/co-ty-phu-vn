import { useState, type ReactNode } from 'react'
import { dropIn } from '../assets/dropIns'
import type { Token } from '../engine/types'
import type { Art } from './newsTalk'
import TokenFigure from './TokenFigure'

// Large drawings for the event cards: flat inks inside a brown line, like the prints on the board.

const INK = '#2f2018'
const PAPER = '#fbf4e2'
const RED = '#c9301e'
const GOLD = '#e6ae3c'
const FONT = { fontFamily: 'inherit', fontWeight: 800, textAnchor: 'middle' } as const

const coin = (x: number, y: number, size = 15) => (
  <g key={`${x} ${y}`} transform={`translate(${x} ${y}) scale(${size / 15})`}>
    <circle cx="1.5" cy="2" r="15" fill="#8a6325" stroke={INK} strokeWidth="2.5" />
    <circle r="15" fill={GOLD} stroke={INK} strokeWidth="2.5" />
    <circle r="10.5" fill="none" stroke="#a87a26" strokeWidth="1.8" />
    <path d="M-4-4h8v8h-8z" fill={PAPER} stroke={INK} strokeWidth="2" />
  </g>
)

const banknote = (turn: number, color: string) => (
  <g key={turn} transform={`rotate(${turn} 120 112)`}>
    <rect x="80" y="12" width="80" height="46" rx="4" fill={color} />
    <rect x="86" y="18" width="68" height="34" rx="2" fill="none" stroke="#3c6a4c" strokeWidth="1.8" />
    <circle cx="120" cy="35" r="11" fill={PAPER} stroke="#3c6a4c" strokeWidth="1.8" />
    <path d="M94 27h10M94 43h10M136 27h10M136 43h10" stroke="#3c6a4c" />
  </g>
)

const lantern = (x: number, y: number, size: number, color: string, shade: string) => (
  <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M0-46v14" />
    <path d="M-13-32h26v7h-26zM-13 25h26v7h-26z" fill={GOLD} />
    <path d="M0-26c34 0 42 12 42 26S34 26 0 26-42 14-42 0s8-26 42-26z" fill={color} />
    <path d="M0-26c13 5 18 14 18 26S13 21 0 26M0-26c-13 5-18 14-18 26s5 21 18 26" fill="none" stroke={shade} strokeWidth="2.4" />
    <path d="M-31-10c2-6 8-9 15-11" fill="none" stroke={PAPER} strokeWidth="3.4" opacity="0.75" />
    <path d="M0 32v10M-6 32v22M6 32v22M0 42v18" stroke={color} strokeWidth="3" />
  </g>
)

const ART: Record<Exclude<Art, 'AHEAD' | 'BACK'>, ReactNode> = {
  // A red envelope with the money already showing.
  GAIN: (
    <>
      {[banknote(-20, '#7fa98a'), banknote(16, '#a9c9a4'), banknote(-3, '#93ba95')]}
      <path d="M70 62h100c4 0 7 3 7 7v62c0 4-3 7-7 7H70c-4 0-7-3-7-7V69c0-4 3-7 7-7z" fill={RED} />
      <path d="M64 66l56 40 56-40" fill="#a92215" />
      <path d="M74 131h92" stroke="#ef8a6c" strokeWidth="2.4" />
      {coin(120, 101, 16)}
      {[coin(204, 128, 13), coin(188, 137, 13), coin(38, 132, 13)]}
    </>
  ),
  // A bill that has been stamped, and the money on its way out.
  LOSS: (
    <>
      <path d="M70 12h86v122l-10.7-9-10.8 9-10.7-9-10.8 9-10.7-9-10.8 9-10.7-9-10.8 9z" fill={PAPER} />
      <path d="M84 32h58M84 47h36M130 47h12M84 60h30M130 60h12M84 73h40M130 73h12" stroke="#8b7a66" strokeWidth="4" />
      <path d="M84 88h58" stroke={INK} strokeWidth="2.4" strokeDasharray="5 4" />
      <g transform="translate(116 104) rotate(-13)">
        <rect x="-39" y="-13" width="78" height="26" rx="4" fill={PAPER} stroke={RED} strokeWidth="4" />
        <text y="7" fontSize="17" fill={RED} stroke="none" {...FONT}>
          ĐÃ THU
        </text>
      </g>
      {[coin(184, 104, 13), coin(207, 78, 14), coin(190, 46, 12)]}
      <path d="M200 22l15-10M209 34l19-4" stroke={PAPER} strokeWidth="4" />
    </>
  ),
  JAIL: (
    <>
      <rect x="54" y="10" width="132" height="130" rx="9" fill="#a39581" />
      <path d="M54 44h20M54 78h20M54 112h20M166 44h20M166 78h20M166 112h20" stroke="#7d705f" />
      <rect x="72" y="26" width="96" height="98" rx="4" fill="#241b15" />
      {[84, 104, 124, 144].map((x) => (
        <g key={x}>
          <rect x={x} y="20" width="12" height="110" rx="5" fill="#cfcabd" />
          <path d={`M${x + 4} 27v96`} stroke="#ffffff" strokeWidth="2.4" />
        </g>
      ))}
      <path d="M68 38h104v11H68zM68 101h104v11H68z" fill="#b3ad9f" />
      <path d="M107 78v-9c0-17 26-17 26 0v9" fill="none" stroke={INK} strokeWidth="12" />
      <path d="M107 78v-9c0-17 26-17 26 0v9" fill="none" stroke="#dcd8cd" strokeWidth="6" />
      <rect x="96" y="76" width="48" height="38" rx="6" fill={GOLD} />
      <path d="M120 89v12" stroke={INK} strokeWidth="7" />
    </>
  ),
  // A ticket out, and the key that goes with it.
  FREE: (
    <>
      <g transform="rotate(-7 120 70)">
        <path d="M38 34h164v24a12 12 0 0 0 0 24v24H38V82a12 12 0 0 0 0-24z" fill={PAPER} />
        <path d="M50 44h140v52H50z" fill="none" stroke={RED} strokeWidth="2.4" />
        <text x="120" y="79" fontSize="25" fill={RED} stroke="none" {...FONT}>
          THOÁT TÙ
        </text>
      </g>
      <g transform="translate(150 117) rotate(-16)" fill={GOLD}>
        <path d="M22-6h54v12h-6v11H59V6h-7v9H42V6H22z" />
        <circle r="24" />
        <circle r="10" fill={PAPER} />
        <path d="M-15-8c3-6 8-9 14-9" fill="none" stroke="#fbe3a4" strokeWidth="3.4" />
      </g>
    </>
  ),
  FESTIVAL: (
    <>
      <path d="M2 16q118 46 236 0" fill="none" stroke={PAPER} strokeWidth="3" />
      {[22, 58, 92, 148, 182, 218].map((x, i) => (
        <path key={x} d={`M${x - 10} ${i % 5 ? 32 : 25}h20l-10 18z`} fill={['#efc23f', PAPER, '#6fb0a4'][i % 3]} strokeWidth="2.4" />
      ))}
      {[
        lantern(48, 88, 0.72, '#efc23f', '#b98a1c'),
        lantern(192, 88, 0.72, '#58a08f', '#2f6d60'),
        lantern(120, 82, 1.12, RED, '#8f1d10'),
      ]}
    </>
  ),
  // One light has gone out, so another one has to do.
  BLACKOUT: (
    <>
      <path d="M76 0v22" stroke={INK} strokeWidth="5" />
      <path d="M62 20h28v16H62z" fill="#54473c" />
      <path d="M76 36c24 0 36 15 36 33 0 13-8 20-13 28-2 4-3 6-3 10H56c0-4-1-6-3-10-5-8-13-15-13-28 0-18 12-33 36-33z" fill="#8f8a80" />
      <path d="M68 105V82l-9-9 10 3 7-7 7 7 10-3-9 9v23" fill="none" stroke="#54473c" strokeWidth="3" />
      <path d="M52 60c2-7 7-11 13-13" fill="none" stroke="#c9c5ba" strokeWidth="4" />
      <circle cx="176" cy="54" r="42" fill="#ffdf8e" opacity="0.2" stroke="none" />
      <circle cx="176" cy="54" r="27" fill="#ffdf8e" opacity="0.32" stroke="none" />
      <path d="M160 78h32v52h-32z" fill={PAPER} />
      <path d="M160 78h32v9c-3 0-4 9-8 9s-3-6-7-6-4 13-8 13-4-9-9-9z" fill="#fffdf6" />
      <path d="M176 78v-10" stroke={INK} strokeWidth="3.4" />
      <path d="M176 28c11 14 15 21 15 29a15 15 0 0 1-30 0c0-8 5-14 15-29z" fill="#f0a02c" />
      <path d="M176 45c5 7 7 10 7 14a7 7 0 0 1-14 0c0-4 3-8 7-14z" fill="#fff0b8" stroke="none" />
      <path d="M138 130h76c-2 9-9 13-20 13h-36c-11 0-18-4-20-13z" fill={GOLD} />
    </>
  ),
  REPAIR: (
    <>
      <path d="M50 66h112v74H50z" fill="#f0d79e" />
      <path d="M62 82h26v26H62z" fill="#5b9c8f" />
      <path d="M75 82v26M62 95h26" />
      <path d="M108 92h30v48h-30z" fill="#8a5329" />
      <path d="M36 70L66 28h80l30 42z" fill="#c4512f" />
      <path d="M58 40h96M48 55h116" stroke="#8f3018" strokeWidth="2.6" />
      <path d="M78 28l-9 42M98 28l-5 42M118 28l3 42M136 28l12 42" stroke="#8f3018" strokeWidth="2.2" />
      <path d="M104 40h20l3 15h-24z" fill="#3f3027" />
      <path d="M58 118c6-5 14 5 22 0M52 130c8-5 16 4 26 0" stroke="#b98f4a" strokeWidth="3" />
      <path d="M182 140L164 26M206 140L188 26" stroke={INK} strokeWidth="9" />
      <path d="M182 140L164 26M206 140L188 26M167 44h24M171 66h23M174 88h24M178 110h24" stroke="#d9a262" strokeWidth="5" />
      <path d="M208 112h26l-4 28h-18z" fill="#7fb0c4" />
      <path d="M208 112c2-14 24-14 26 0" fill="none" />
      <path d="M206 110h30v7c-4 0-4 7-8 7s-3-5-7-5-4 9-8 9-3-11-7-11z" fill={PAPER} />
    </>
  ),
  // The office wants its share: a ledger, a stamp and what is due.
  TAX: (
    <>
      <path d="M44 34h70c6 0 10 3 10 8 0-5 4-8 10-8h62v92h-62c-6 0-10 3-10 8 0-5-4-8-10-8H44z" fill={PAPER} />
      <path d="M124 42v90" />
      <path d="M58 82h48M58 95h48M58 108h34" stroke="#8b7a66" strokeWidth="4" />
      <text x="83" y="68" fontSize="24" fill={RED} stroke="none" {...FONT}>
        THUẾ
      </text>
      <circle cx="166" cy="96" r="21" fill="none" stroke={RED} strokeWidth="4" />
      <path d="M166 82l4 9 10 1-8 7 3 10-9-5-9 5 3-10-8-7 10-1z" fill={RED} stroke="none" />
      <g transform="translate(178 40) rotate(18)">
        <path d="M-7-8h14l4 26h-22z" fill="#8a5329" />
        <circle cy="-18" r="14" fill="#a9683a" />
        <path d="M-21 18h42v11h-42z" fill={GOLD} />
        <path d="M-7-24c2-3 4-4 7-4" stroke="#e8b98a" strokeWidth="3" />
      </g>
      {[coin(30, 130, 13), coin(46, 137, 13)]}
    </>
  ),
  PARKING: (
    <>
      <path d="M84 84h12v56H84z" fill="#b7b1a3" />
      <rect x="44" y="6" width="92" height="88" rx="12" fill="#2b66ab" />
      <rect x="51" y="13" width="78" height="74" rx="7" fill="none" stroke={PAPER} strokeWidth="4" />
      <text x="90" y="74" fontSize="66" fill={PAPER} stroke="none" {...FONT}>
        P
      </text>
      <g transform="translate(66 78) scale(0.72)">{[banknote(-14, '#7fa98a'), banknote(13, '#a9c9a4')]}</g>
      {[[152, 137], [178, 137], [204, 137], [165, 122], [191, 122], [178, 107]].map(([x, y]) => coin(x, y, 14))}
    </>
  ),
  // The whole street in one hand: house, villa and hotel.
  MONOPOLY: (
    <>
      <path d="M14 122h212v22H14z" fill={GOLD} />
      <path d="M22 129h196" stroke="#fbe3a4" strokeWidth="2.6" />
      <path d="M30 88h38v34H30z" fill="#f0d08a" />
      <path d="M22 90l27-24 27 24z" fill="#c4512f" />
      <path d="M43 104h12v18H43z" fill="#8a5329" />
      <path d="M88 62h52v60H88z" fill="#f6e3b4" />
      <path d="M80 64l12-18h44l12 18z" fill="#c4512f" />
      <path d="M82 92h64l-5-9H87z" fill="#c4512f" />
      <path d="M97 69h12v11H97zM119 69h12v11h-12zM97 99h12v14H97z" fill="#4f9a86" />
      <path d="M118 98h14v24h-14z" fill="#8a5329" />
      <path d="M160 46h52v76h-52z" fill="#fbf0d2" />
      <path d="M150 48c12-2 18-8 24-18h24c6 10 12 16 24 18z" fill="#b8402a" />
      <path d="M178 30l8-12 8 12z" fill={GOLD} />
      <path d="M168 56h9v11h-9zM182 56h9v11h-9zM196 56h9v11h-9zM168 75h9v11h-9zM182 75h9v11h-9zM196 75h9v11h-9z" fill="#4f9a86" />
      <path d="M175 122V98c0-8 22-8 22 0v24z" fill="#8a5329" />
      <path d="M114 4l5 10.5 11.5 1.5-8.5 8 2 11.5-10-5.5-10 5.5 2-11.5-8.5-8 11.5-1.5z" fill={GOLD} />
    </>
  ),
}

const DRAWN = { stroke: INK, strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** Stays within its box, which has to be a flex box with a height of its own. Purely visual: the card says in words what has happened. A picture from public/cards/ goes before the drawing. */
export default function SpotlightArt({ art, token }: { art: Art; token: Token }) {
  const [isBroken, setIsBroken] = useState(false)
  const url = dropIn(`cards/${art.toLowerCase()}.webp`)
  if (url && !isBroken) {
    return <img src={url} alt="" draggable={false} className="max-h-full max-w-full rounded-lg border-4 border-paper object-contain" onError={() => setIsBroken(true)} />
  }
  if (art !== 'AHEAD' && art !== 'BACK') {
    return (
      <svg viewBox="0 0 240 150" className="size-full overflow-visible" aria-hidden="true" {...DRAWN}>
        {ART[art]}
      </svg>
    )
  }
  return (
    <>
      {/* Long enough to be seen on both sides of the figure. */}
      <svg viewBox="0 0 330 150" className="absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)]" aria-hidden="true" {...DRAWN}>
        <g transform={art === 'BACK' ? 'matrix(-1 0 0 1 330 0)' : undefined}>
          <path d="M18 58h222V28l78 52-78 52v-30H18z" fill="#8a6325" />
          <path d="M14 52h222V22l78 52-78 52V96H14z" fill={GOLD} />
          <path d="M24 64h22v20H24zM56 64h14v20H56z" fill={PAPER} stroke="none" />
          <path d="M247 42l47 31" fill="none" stroke="#fbe3a4" strokeWidth="4" />
        </g>
      </svg>
      <TokenFigure token={token} className="relative z-10 aspect-auto! max-h-full w-auto h-auto max-w-[70%]" />
    </>
  )
}
