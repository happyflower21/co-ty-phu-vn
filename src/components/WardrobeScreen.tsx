import { ArrowLeft, Dices } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { playSound, setSoundOn } from '../audio/soundEngine'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { useRemembered } from '../hooks/useRemembered'
import { soundsOf } from '../hooks/useSoundtrack'
import { DICE_MS } from '../network/pace'
import { DICE_SETS, TOKENS } from '../network/protocol'
import { ARENA_NAMES, ARENAS, DICE_LOOKS, TOKEN_NAMES } from '../scene/print'
import type { Exhibit } from '../scene/showcase'
import ShowcaseCanvas from '../scene/ShowcaseCanvas'
import ArenaFigure from './ArenaFigure'
import Box from './Box'
import DiceFigure from './DiceFigure'
import TokenFigure from './TokenFigure'

interface Tab {
  title: string
  note: string
  /** What is on show, which is also what has been chosen. */
  exhibit: Exhibit
  picture: ReactNode
  options: { id: string; name: string; badge?: string; about?: readonly string[]; picture: ReactNode; onPick: () => void }[]
}

const pair = (dice: keyof typeof DICE_LOOKS, className: string) => (
  <span className="flex justify-center gap-1.5">
    {[5, 1].map((value) => (
      <DiceFigure key={value} dice={dice} value={value} className={className} />
    ))}
  </span>
)

/** What a player can choose for themselves. Every choice counts at once, so there is nothing to save. */
export default function WardrobeScreen({ game, onClose }: { game: Multiplayer; onClose: () => void }) {
  const { profile } = game
  const [arena, setArena] = useRemembered('arena', ARENAS)
  const [sound] = useRemembered('sound', ['ON', 'OFF'])
  useEffect(() => setSoundOn(sound === 'ON'), [sound])
  const [open, setOpen] = useState(0)
  const [throws, setThrows] = useState(0)
  const tabList = useRef<HTMLDivElement>(null)

  const tabs: Tab[] = [
    {
      title: 'Linh vật',
      note: 'Trong một phòng, linh vật nào có người chọn trước thì thuộc về người đó.',
      exhibit: { kind: 'TOKEN', choice: profile.token },
      picture: <TokenFigure token={profile.token} className="h-4/5" />,
      options: TOKENS.map((token) => ({
        id: token,
        name: TOKEN_NAMES[token],
        picture: <TokenFigure token={token} className="mx-auto w-full max-w-24" />,
        onPick: () => game.updateProfile({ ...profile, token }),
      })),
    },
    {
      title: 'Xúc xắc',
      note: 'Cả bàn đều thấy bộ xúc xắc này mỗi khi bạn đổ.',
      exhibit: { kind: 'DICE', choice: profile.dice },
      picture: pair(profile.dice, 'w-28'),
      options: DICE_SETS.map((dice) => ({
        id: dice,
        name: DICE_LOOKS[dice].name,
        badge: DICE_LOOKS[dice].badge,
        about: [DICE_LOOKS[dice].made, `Khi tung: ${DICE_LOOKS[dice].effects}`],
        picture: pair(dice, 'w-9 sm:w-11'),
        onPick: () => game.updateProfile({ ...profile, dice }),
      })),
    },
    {
      title: 'Sân đấu',
      note: 'Chỉ hiện trên máy của bạn, người khác vẫn thấy sân họ chọn.',
      exhibit: { kind: 'ARENA', choice: arena },
      picture: <ArenaFigure arena={arena} hasBoard className="w-4/5" />,
      options: ARENAS.map((choice) => ({
        id: choice,
        name: ARENA_NAMES[choice],
        picture: <ArenaFigure arena={choice} className="w-full" />,
        onPick: () => setArena(choice),
      })),
    },
  ]
  const { title, note, exhibit, picture, options } = tabs[open]

  /** As it is going to sound on the board. */
  const hearThrow = (dice: [number, number]) => {
    for (const [sound, delayMs] of soundsOf({ kind: 'ROLL', playerId: '', dice }, null, profile.dice)) playSound(sound, DICE_MS + delayMs)
  }

  const move = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    const next = (open + step + tabs.length) % tabs.length
    setOpen(next)
    tabList.current!.querySelectorAll<HTMLElement>('[role=tab]')[next].focus()
  }

  return (
    <Box
      top={
        <>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-3xl leading-tight font-extrabold text-brick">Tủ đồ</h1>
            <button type="button" className="btn" onClick={onClose}>
              <ArrowLeft aria-hidden size={20} />
              Về sảnh
            </button>
          </div>
          <div ref={tabList} role="tablist" aria-label="Tủ đồ" className="mt-5 grid grid-cols-3 gap-2" onKeyDown={move}>
            {tabs.map((tab, i) => (
              <button
                key={tab.title}
                type="button"
                role="tab"
                id={`tab-${i}`}
                aria-selected={i === open}
                aria-controls="drawer"
                tabIndex={i === open ? 0 : -1}
                className="btn px-2 whitespace-nowrap aria-selected:btn-brick"
                onClick={() => setOpen(i)}
              >
                {tab.title}
              </button>
            ))}
          </div>
        </>
      }
      tray={
        // As high as the tallest drawer, so that nothing jumps from tab to tab.
        <div className="grid items-center wide:max-lg:sticky wide:max-lg:top-2 lg:min-h-[45.25rem]">
          <div className="relative h-[min(20rem,42dvh)] wide:max-lg:h-[min(20rem,85dvh)] lg:h-[34rem]">
            <ShowcaseCanvas exhibit={exhibit} throws={throws} onThrow={hearThrow}>
              {picture}
            </ShowcaseCanvas>
            {exhibit.kind === 'DICE' && (
              <button type="button" className="btn absolute bottom-2 left-1/2 -translate-x-1/2" onClick={() => setThrows(throws + 1)}>
                <Dices aria-hidden size={20} />
                Tung thử
              </button>
            )}
          </div>
        </div>
      }
      bottom={
        <div role="tabpanel" id="drawer" aria-labelledby={`tab-${open}`}>
          <fieldset className="@container min-w-0">
            <legend className="sr-only">{title}</legend>
            <div className={`grid gap-2.5 ${options[0].about ? '' : options.length > 4 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {options.map(({ id, name, badge, about, picture: small, onPick }) => (
                <label
                  key={id}
                  className={`grid cursor-pointer gap-1.5 rounded-lg border-2 px-2 pt-3 pb-2.5 has-checked:border-brick has-focus-visible:outline-3 has-focus-visible:outline-offset-2 ${
                    badge
                      ? 'border-[#a27a3a] bg-[#f9e9bf] shadow-[inset_0_0_0_3px_#fffdf6,inset_0_0_0_4px_#b98b3e]'
                      : 'border-print bg-[#fffdf8] has-checked:bg-[#fbeee0]'
                  } ${about ? 'grid-cols-[auto_1fr] items-center gap-x-3 gap-y-0.5 px-3 py-2' : 'content-start text-center has-checked:text-brick'}`}
                >
                  <input
                    type="radio"
                    name={title}
                    className="sr-only"
                    checked={id === exhibit.choice}
                    onChange={onPick}
                  />
                  {about ? <span className="@min-[24rem]:row-span-3">{small}</span> : small}
                  <span className="grid gap-1">
                    <span className={`leading-tight font-bold text-balance ${about ? 'text-[17px]' : 'text-[15px]'}`}>{name}</span>
                    {badge && (
                      <span className="justify-self-start rounded-md bg-brick px-2 py-1 text-[13px] leading-tight font-bold text-[#fff3cf]">
                        {badge}
                      </span>
                    )}
                  </span>
                  {about?.map((line) => (
                    <span key={line} className="col-span-2 text-sm leading-snug @min-[24rem]:col-span-1 @min-[24rem]:col-start-2">
                      {line}
                    </span>
                  ))}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="mt-4 text-[15px] leading-snug">{note}</p>
        </div>
      }
    />
  )
}
