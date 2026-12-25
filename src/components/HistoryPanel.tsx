import { X } from 'lucide-react'
import { useState } from 'react'
import type { Chronicle } from '../engine/chronicle'
import type { GameState } from '../engine/types'
import { TOKEN_INK } from '../scene/print'
import { lineOf, pickLines, TOPICS, topicOf, type Topic } from './historyTalk'
import { NEWS_ICONS } from './newsIcons'
import { whoseNews } from './newsTalk'

/** Everything that has happened, opened by the bar at the top. Only has something in it while it is open. */
export default function HistoryPanel({ state, story, myId }: { state: GameState; story: Chronicle; myId: string }) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <div
      id="history"
      popover="auto"
      role="dialog"
      aria-label="Lịch sử trận đấu"
      onToggle={(event) => setIsOpen(event.newState === 'open')}
      className="sheet fixed inset-x-0 below-bar mx-auto h-[min(34rem,calc(100dvh-1rem))] w-[min(34rem,calc(100vw-1rem))] flex-col gap-2 overflow-hidden px-5 pt-4 pb-4 text-ink open:flex sm:px-6"
    >
      {isOpen && <Lines state={state} story={story} myId={myId} />}
    </div>
  )
}

function Lines({ state, story, myId }: { state: GameState; story: Chronicle; myId: string }) {
  const [playerId, setPlayerId] = useState('')
  const [topic, setTopic] = useState<Topic | ''>('')
  const lines = pickLines(story.entries, playerId, topic)
  return (
    <>
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-xl font-extrabold">Lịch sử trận đấu</h2>
        <button type="button" popoverTarget="history" popoverTargetAction="hide" aria-label="Đóng" className="btn btn-switch">
          <X aria-hidden size={20} />
        </button>
      </div>
      {state.isTampered && <p className="text-sm font-bold text-brick">Ván này đã có Admin can thiệp nên không tính vào thành tích.</p>}
      <div className="flex gap-2">
        <select aria-label="Lọc theo người chơi" className="field min-h-11 px-2 text-base font-bold" value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
          <option value="">Mọi người chơi</option>
          {state.players.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
              {id === myId && ' (bạn)'}
            </option>
          ))}
        </select>
        <select aria-label="Lọc theo loại" className="field min-h-11 px-2 text-base font-bold" value={topic} onChange={(e) => setTopic(e.target.value as Topic | '')}>
          <option value="">Mọi sự kiện</option>
          {Object.entries(TOPICS).map(([key, { name }]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <ol className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-print">
        {lines.length === 0 && <li className="py-6 text-center text-ink-soft">Chưa có gì để xem.</li>}
        {lines.map((entry) => {
          const { id, turn, event } = entry
          const Icon = NEWS_ICONS[event.kind]
          const { ink } = TOPICS[topicOf(entry)]
          const player = state.players.find((p) => p.id === event.playerId)
          return (
            <li key={id} className="flex items-center gap-2.5 border-b border-print py-1.5">
              <span aria-hidden className="grid size-8 flex-none place-items-center rounded-full text-paper" style={{ background: ink }}>
                <Icon size={17} strokeWidth={2.3} />
              </span>
              <p className="min-w-0 flex-1 text-[15px] leading-snug">
                {event.kind !== 'START' && event.kind !== 'UNSOLD' && (
                  <span aria-hidden className="mr-1.5 inline-block size-2.5 rounded-full" style={{ background: player && TOKEN_INK[player.token].primary }} />
                )}
                <b className="font-extrabold">{whoseNews(event, state, myId)}</b> {lineOf(entry, state, myId)}
              </p>
              <span className="flex-none text-sm text-ink-soft">Lượt {turn}</span>
            </li>
          )
        })}
      </ol>
    </>
  )
}
