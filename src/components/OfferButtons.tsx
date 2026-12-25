import type { Multiplayer } from '../hooks/useMultiplayerGame'
import type { Offer } from './tableTalk'

export default function OfferButtons({ game, offers }: { game: Multiplayer; offers: Offer[] }) {
  if (offers.length === 0) return null
  return (
    <div className="pointer-events-auto flex flex-wrap justify-center gap-x-2 gap-y-2.5 pb-1 lg:gap-x-3">
      {offers.map(({ move, label, detail, isMain }) => (
        <button
          key={JSON.stringify(move)}
          type="button"
          className={`btn landscape:max-lg:px-2.5 low:px-2.5 ${isMain ? 'btn-brick' : ''}`}
          disabled={game.isBlocked}
          onClick={() => game.play(move)}
        >
          <span>
            {label}
            {detail && <span className="block text-sm font-medium">{detail}</span>}
          </span>
        </button>
      ))}
    </div>
  )
}
