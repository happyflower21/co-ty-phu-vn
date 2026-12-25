import { useId, useState } from 'react'
import { dropIn } from '../assets/dropIns'
import TableIcon from './TableIcon'

/** What is drawn here in place of a file that nobody has put into public/icons/. */
const DRAWN = { 'sell-house': 'SALE', 'mortgage-seal': 'SEAL', 'gold-coin': 'COIN' } as const

/** Purely visual: a small thing made of clay and brass, photographed or drawn. */
export default function CraftIcon({ name, className }: { name: keyof typeof DRAWN | 'warning-pin'; className: string }) {
  const [isBroken, setIsBroken] = useState(false)
  const url = dropIn(`icons/${name}.webp`)
  if (url && !isBroken) return <img src={url} alt="" draggable={false} className={`flex-none object-contain ${className}`} onError={() => setIsBroken(true)} />
  return name === 'warning-pin' ? <WarningPin className={className} /> : <TableIcon icon={DRAWN[name]} className={className} />
}

/** A sign of red clay on a wooden back, held by a brass pin. Modelled like the photographs that it stands next to. */
function WarningPin({ className }: { className: string }) {
  const id = useId()
  const sign = 'M57.6 24.4a7.4 7.4 0 0 0-13.2 0L10.9 81.2a7.4 7.4 0 0 0 6.5 11h67.2a7.4 7.4 0 0 0 6.5-11z'
  return (
    <svg viewBox="0 0 100 100" className={`flex-none ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}clay`} x1="0.2" y1="0" x2="0.75" y2="1">
          <stop offset="0" stopColor="#e0533a" />
          <stop offset="0.45" stopColor="#c23a26" />
          <stop offset="1" stopColor="#8f2416" />
        </linearGradient>
        <linearGradient id={`${id}wood`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c08a51" />
          <stop offset="1" stopColor="#7c4d27" />
        </linearGradient>
        <radialGradient id={`${id}brass`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffe9ae" />
          <stop offset="0.45" stopColor="#dcae55" />
          <stop offset="1" stopColor="#8b5e2a" />
        </radialGradient>
      </defs>
      {/* The board behind it, and the thickness of the clay. */}
      <path d={sign} transform="translate(2.4 4.6)" fill={`url(#${id}wood)`} />
      <path d={sign} transform="translate(0.8 2)" fill="#6e1a0f" />
      <path d={sign} fill={`url(#${id}clay)`} />
      <path d="M48.6 27.6 17.8 80" fill="none" stroke="#f3917b" strokeWidth="3" strokeLinecap="round" opacity="0.75" />
      <path d="M22 86.6h58" fill="none" stroke="#7a1c10" strokeWidth="2.4" strokeLinecap="round" opacity="0.6" />
      {/* Pressed in: a dark edge at the top left, a light one below. */}
      <g fill="none" strokeLinecap="round">
        <path d="M51 45.6v17.8M51 76.6h.01" stroke="#6e1a0f" strokeWidth="11.4" transform="translate(-1 -1.2)" />
        <path d="M51 45.6v17.8M51 76.6h.01" stroke="#fdf3dc" strokeWidth="9.6" />
      </g>
      <ellipse cx="52.4" cy="17.4" rx="9.4" ry="9" fill="#5a1a10" opacity="0.45" />
      <circle cx="51" cy="14.6" r="9.2" fill={`url(#${id}brass)`} stroke="#7c5320" strokeWidth="1.2" />
      <path d="M45.8 13a6 6 0 0 1 4.4-4.6" fill="none" stroke="#fff6da" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
