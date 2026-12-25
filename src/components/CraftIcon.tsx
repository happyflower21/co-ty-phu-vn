import { useState } from 'react'
import { dropIn } from '../assets/dropIns'
import TableIcon from './TableIcon'

/** What is drawn here in place of a file that nobody has put into public/icons/. */
const DRAWN = { 'sell-house': 'SALE', 'mortgage-seal': 'SEAL', 'gold-coin': 'COIN', 'warning-pin': 'DEBT' } as const

/** Purely visual: a small thing made of clay and brass, photographed or drawn. */
export default function CraftIcon({ name, className }: { name: keyof typeof DRAWN; className: string }) {
  const [isBroken, setIsBroken] = useState(false)
  const url = dropIn(`icons/${name}.webp`)
  if (!url || isBroken) return <TableIcon icon={DRAWN[name]} className={className} />
  return <img src={url} alt="" draggable={false} className={`flex-none object-contain ${className}`} onError={() => setIsBroken(true)} />
}
