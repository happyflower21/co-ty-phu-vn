import type { ReactNode } from 'react'
import type { Status } from './playerStatus'

// Small things of the game, drawn to be told apart at the size of a letter: flat inks inside a brown line.

const INK = '#2f2018'
const PAPER = '#fbf4e2'
const RED = '#c9301e'
const GOLD = '#e6ae3c'

const ICONS: Record<Status['icon'] | 'COIN' | 'LAND' | 'HOUSE' | 'CROWN' | 'SALE' | 'SEAL', ReactNode> = {
  /** Old Vietnamese cash with its square hole, struck in relief. */
  COIN: (
    <>
      <circle cx="12" cy="12" r="10" fill={GOLD} />
      <path d="M4.6 12.4A7.5 7.5 0 0 1 12 4.6" stroke="#fbe6ad" strokeWidth="1.8" fill="none" />
      <path d="M19.4 11.6A7.5 7.5 0 0 1 12 19.4" stroke="#a87a26" strokeWidth="1.8" fill="none" />
      <path d="M9.2 9.2h5.6v5.6H9.2z" fill={PAPER} />
    </>
  ),
  LAND: (
    <>
      <path d="M2 11.5v3.6l10 6 10-6v-3.6z" fill="#a9713f" />
      <path d="M12 4.6l10 6-10 6-10-6z" fill="#8dbb74" />
    </>
  ),
  HOUSE: (
    <>
      <path d="M5 11h14v10H5z" fill="#f6e3b4" />
      <path d="M12 2.6l10 9H2z" fill="#c4512f" />
      <path d="M10 15h4v6h-4z" fill="#8a5329" />
    </>
  ),
  /** With a brass price tag. */
  SALE: (
    <>
      <path d="M3.6 10.4h13.6v11H3.6z" fill="#f6e3b4" />
      <path d="M10.4 2l9.6 9H.8z" fill="#c4512f" />
      <path d="M7.4 14.6h4v6.8h-4z" fill="#8a5329" />
      <path d="M17.8 10.4l3.6 3v8.2h-7.2v-8.2z" fill={GOLD} />
      <path d="M17.8 14h.01" strokeWidth="2.2" />
    </>
  ),
  /** A key pressed into wax. */
  SEAL: (
    <>
      <path d="M12 1.8c2.2 0 2.6 1.6 4.6 2.2s3.8.6 4.8 2.6-.4 3.2-.2 5.4 1.4 3.6 0 5.6-3 1.6-4.8 2.6-2.2 2-4.4 2-2.8-1.2-4.6-2-3.6-.6-4.8-2.6.4-3.4.2-5.6-1.4-3.4-.2-5.4 2.8-2 4.8-2.6S9.8 1.8 12 1.8z" fill={RED} />
      <circle cx="12" cy="12" r="6.8" fill="#a8241a" stroke="#7a150c" strokeWidth="1.2" />
      <path d="M11 13l4.6-4.6M13.8 10.2l1.8 1.8" stroke={GOLD} strokeWidth="2.2" />
      <circle cx="9.6" cy="14.4" r="2" fill="none" stroke={GOLD} strokeWidth="1.9" />
    </>
  ),
  CROWN: (
    <>
      <path d="M4 18.6L2 7l5.6 4L12 3.4l4.4 7.6L22 7l-2 11.6z" fill={GOLD} />
      <path d="M4 18.6h16V22H4z" fill={RED} />
    </>
  ),
  JAIL: (
    <>
      <rect x="2.4" y="2.4" width="19.2" height="19.2" rx="3" fill="#2b2622" stroke="#77726a" strokeWidth="2.6" />
      <path d="M7.6 4v16M12 4v16M16.4 4v16" stroke="#cfcabd" strokeWidth="2.3" />
      <path d="M4 12h16" stroke="#a39d91" strokeWidth="2.3" />
    </>
  ),
  /** The brass key to the cell. */
  JAIL_CARD: (
    <>
      <path d="M11 11l9.4 9.4M15.4 15.4l3-3M18.6 18.6l2.6-2.6" stroke={INK} strokeWidth="5.4" />
      <path d="M11 11l9.4 9.4M15.4 15.4l3-3M18.6 18.6l2.6-2.6" stroke={GOLD} strokeWidth="2.6" />
      <circle cx="8" cy="8" r="6" fill={GOLD} />
      <circle cx="8" cy="8" r="2.3" fill={PAPER} />
    </>
  ),
  FESTIVAL: (
    <>
      <path d="M12 1.4v3M12 19.6v3.2M9 19.6v2.2M15 19.6v2.2" stroke={RED} strokeWidth="1.8" />
      <ellipse cx="12" cy="12" rx="9.6" ry="6.6" fill={RED} />
      <path d="M12 5.4c-4.6 3-4.6 10.2 0 13.2M12 5.4c4.6 3 4.6 10.2 0 13.2" stroke="#8f1d10" strokeWidth="1.3" fill="none" />
      <path d="M8 4.2h8v2.4H8zM8 17.4h8v2.4H8z" fill={GOLD} />
    </>
  ),
  BLACKOUT: (
    <>
      <path d="M15.4.8L3.8 14h6.4L8 23.2 20.4 9.6h-6.8z" fill="#f0c74f" />
      <path d="M2.4 3l19.2 18" stroke={RED} strokeWidth="2.6" />
    </>
  ),
  DOUBLES: (
    <>
      <g transform="rotate(-12 8 9)">
        <rect x="1.6" y="2.6" width="12.4" height="12.4" rx="3" fill={PAPER} />
        <path d="M5 6h.01M10.6 11.6h.01M7.8 8.8h.01" stroke={RED} strokeWidth="2.6" />
      </g>
      <g transform="rotate(10 16 16)">
        <rect x="9.6" y="9.6" width="12.4" height="12.4" rx="3" fill={PAPER} />
        <path d="M13 13h.01M18.6 18.6h.01M15.8 15.8h.01" stroke={RED} strokeWidth="2.6" />
      </g>
    </>
  ),
  DEBT: (
    <>
      <path d="M12 2.4l10.4 18.4H1.6z" fill={RED} />
      <path d="M12 9v5M12 17.6h.01" stroke={PAPER} strokeWidth="2.8" />
    </>
  ),
  OFFLINE: (
    <>
      <path d="M2.4 9.6a14 14 0 0 1 19.2 0M6 13.6a9 9 0 0 1 12 0M9.4 17.2a4 4 0 0 1 5.2 0" stroke="#6d665c" strokeWidth="2.6" fill="none" />
      <path d="M4 3l16 18" stroke={PAPER} strokeWidth="6" />
      <path d="M4 3l16 18" stroke={RED} strokeWidth="2.8" />
    </>
  ),
}

/** Purely visual: the text next to it says the same. */
export default function TableIcon({ icon, className }: { icon: keyof typeof ICONS; className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`flex-none overflow-visible ${className}`}
      aria-hidden="true"
      stroke={INK}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[icon]}
    </svg>
  )
}
