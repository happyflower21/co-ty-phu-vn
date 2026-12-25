/** Vermilion ink from a carved seal, as at the foot of every deed. */
export default function Seal({ words, className }: { words: [upper: string, lower: string]; className: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <g fill="none" stroke="#a8321f">
        <circle cx="50" cy="50" r="46" strokeWidth="4.5" />
        <circle cx="50" cy="50" r="39.5" strokeWidth="1.6" />
        <path d="M14 33h72M14 68h72" strokeWidth="1.6" />
      </g>
      <g fill="#a8321f" textAnchor="middle" fontWeight="900">
        <path d="M50 13.5l2.5 5.2 5.7.8-4.2 4 1.1 5.7L50 26.4l-5.1 2.8 1.1-5.7-4.2-4 5.7-.8zM50 88l2.2-4.6 5-.7-3.7-3.5 1-5L50 76.6l-4.5-2.4 1 5-3.7 3.5 5 .7z" />
        <text x="50" y="49" fontSize="16.5">
          {words[0]}
        </text>
        <text x="50" y="64" fontSize="16.5">
          {words[1]}
        </text>
      </g>
    </svg>
  )
}
