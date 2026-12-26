import { Dices, Map as BoardIcon, Minus, PanelLeft, PanelRight, SearchCheck, Settings, Users, WalletCards, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { CARD_NAMES, dropIn, EFFECT_NAMES, ICON_NAMES, JINGLE_NAMES, MODEL_NAMES } from '../assets/dropIns'
import { playMusic, playSound } from '../audio/soundEngine'
import { BOARD, OWNABLE_TILES, setOf } from '../engine/boardData'
import { CARDS } from '../engine/cardsData'
import { getFinalRankings } from '../engine/reducer'
import type { AdminAction, Card, ColorGroup, DeckKind, GameState, Level, Player } from '../engine/types'
import type { AdminAccess } from '../hooks/useAdminAccess'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import type { Graphics } from '../hooks/useQuality'
import { useRemembered } from '../hooks/useRemembered'
import type { SoundSettings } from '../hooks/useSound'
import { TOKENS } from '../network/protocol'
import { money, TOKEN_INK } from '../scene/print'
import { QUALITIES, QUALITY_NAMES } from '../scene/quality'
import { renderStats } from '../scene/renderStats'
import DiceFigure from './DiceFigure'
import GameOverPanel from './GameOverPanel'
import type { TilePicker } from './GameScreen'
import { headlineOf } from './newsTalk'
import TokenFigure from './TokenFigure'

// The host's workbench, to try out whatever takes long to come up by itself. Only downloaded when somebody opens it.

type TabName = 'DICE' | 'PLAYERS' | 'BOARD' | 'CARDS' | 'INSPECTOR'
const TABS: { name: TabName; label: string; Icon: LucideIcon }[] = [
  { name: 'DICE', label: 'Xúc xắc & Đi', Icon: Dices },
  { name: 'PLAYERS', label: 'Người chơi', Icon: Users },
  { name: 'BOARD', label: 'Bàn cờ', Icon: BoardIcon },
  { name: 'CARDS', label: 'Thẻ & Test UI', Icon: WalletCards },
  { name: 'INSPECTOR', label: 'Kiểm tra', Icon: SearchCheck },
]
const PIPS = [1, 2, 3, 4, 5, 6]
/** The cheapest three, which leaves the expensive streets to the others. */
const WINNING_GROUPS: ColorGroup[] = ['BROWN', 'LIGHT_BLUE', 'PINK']

interface Props {
  game: Multiplayer
  access: AdminAccess
  sound: SoundSettings
  graphics: Graphics
  /** Has clicks on the board choose a tile here, until it is told null. */
  onPicker: (picker: TilePicker | null) => void
}

export default function AdminDashboard(props: Props) {
  return props.access.isUnlocked ? <Dashboard {...props} /> : <PinBox access={props.access} />
}

const FRAME = 'fixed z-50 rounded-xl border-2 border-brass bg-walnut text-paper shadow-lifted motion-safe:animate-lay-down'

function PinBox({ access }: { access: AdminAccess }) {
  const [pin, setPin] = useState('')
  const [isWrong, setIsWrong] = useState(false)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (access.unlock(pin)) return
    setIsWrong(true)
    setPin('')
  }
  return (
    <form
      role="dialog"
      aria-label="Bảng Quản Trị"
      className={`${FRAME} inset-x-0 top-1/3 mx-auto grid w-[min(20rem,calc(100vw-2rem))] gap-3 p-4`}
      onSubmit={submit}
    >
      <label className="grid gap-2 text-lg font-extrabold">
        Nhập mã PIN quản trị
        <input
          className="field text-center font-extrabold tracking-[0.3em] text-ink"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
      </label>
      <p role="alert" className="text-[15px] font-bold empty:hidden">
        {isWrong && 'Mã PIN chưa đúng, bạn thử lại nhé.'}
      </p>
      <div className="grid grid-cols-2 gap-3 pb-1">
        <button type="button" className="btn text-ink" onClick={access.close}>
          Đóng
        </button>
        <button type="submit" className="btn btn-brick" disabled={!pin}>
          Mở bảng
        </button>
      </div>
    </form>
  )
}

/** What every tab works with. */
interface Desk {
  game: Multiplayer
  state: GameState
  act: (action: AdminAction, done: string) => void
  /** Whom the buttons are about. Shared by the tabs, like the tile. */
  player: Player
  onPlayer: (id: string) => void
  tile: number
  onTile: (tile: number) => void
}

function Dashboard({ game, access, sound, graphics, onPicker }: Props) {
  const { state } = game
  const [tab, setTab] = useState<TabName>('DICE')
  const [isFolded, setIsFolded] = useState(false)
  const [side, setSide] = useRemembered('adminSide', ['RIGHT', 'LEFT'])
  const [isSilent, setIsSilent] = useState(false)
  const [report, setReport] = useState<{ text: string; isError: boolean } | null>(null)
  const [playerId, setPlayerId] = useState(game.myId)
  const [tile, setTile] = useState(1)
  const [isPicking, setIsPicking] = useState(false)
  const [isPreviewing, setIsPreviewing] = useState(false)

  const isPicked = isPicking && !isFolded
  useEffect(() => {
    if (!isPicked) return
    onPicker({ tile, onPick: setTile })
    return () => onPicker(null)
  }, [isPicked, tile, onPicker])

  const act = (action: AdminAction, done: string) => {
    const error = game.admin.act({ ...action, silent: isSilent })
    setReport({ text: error ?? `Đã xong: ${done}`, isError: error !== null })
  }
  const inGame = state?.players.filter(({ bankrupt }) => !bankrupt) ?? []
  const player = inGame.find(({ id }) => id === playerId) ?? inGame[0]
  const desk = state && state.phase !== 'LOBBY' ? { game, state, act, player, onPlayer: setPlayerId, tile, onTile: setTile } : null
  const edge = side === 'LEFT' ? 'left-[max(0.5rem,env(safe-area-inset-left))]' : 'right-[max(0.5rem,env(safe-area-inset-right))]'

  if (isFolded) {
    // Halfway up, because the players have the corners.
    return (
      <button
        type="button"
        className={`${FRAME} ${edge} top-1/2 flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 font-extrabold`}
        onClick={() => setIsFolded(false)}
      >
        <Settings aria-hidden size={18} />
        Admin
      </button>
    )
  }
  return (
    <>
      <section
        aria-label="Bảng Quản Trị"
        className={`${FRAME} ${edge} top-[max(0.5rem,env(safe-area-inset-top))] bottom-[max(0.5rem,env(safe-area-inset-bottom))] grid w-[min(22.5rem,calc(100vw-1rem))] grid-rows-[auto_auto_1fr_auto] overflow-hidden portrait:max-sm:top-auto portrait:max-sm:h-[60dvh]`}
      >
        <header className="grid gap-1 pt-1.5 pr-1.5 pb-1.5 pl-3.5">
          <div className="flex items-center">
            <h2 className="mr-auto text-lg font-extrabold">Bảng Quản Trị</h2>
            <HeaderButton
              label={side === 'LEFT' ? 'Chuyển sang mép phải' : 'Chuyển sang mép trái'}
              Icon={side === 'LEFT' ? PanelRight : PanelLeft}
              onClick={() => setSide(side === 'LEFT' ? 'RIGHT' : 'LEFT')}
            />
            <HeaderButton label="Thu gọn" Icon={Minus} onClick={() => setIsFolded(true)} />
            <HeaderButton label="Đóng" Icon={X} onClick={access.close} />
          </div>
          <label
            title={'Khi bật, thanh tin của ván không hiện dòng "Admin…"'}
            className="mr-2 flex cursor-pointer items-center justify-between gap-3 text-[15px] font-bold"
          >
            Im lặng (Silent)
            <input type="checkbox" role="switch" className="switch" checked={isSilent} onChange={(e) => setIsSilent(e.target.checked)} />
          </label>
        </header>
        <div className="grid grid-cols-5 gap-0.5 px-1.5">
          {TABS.map(({ name, label, Icon }) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              className="grid min-h-15 cursor-pointer content-center justify-items-center gap-1 rounded-t-lg text-[13px] leading-[1.15] font-bold outline-offset-[-3px] focus-visible:outline-brass aria-pressed:bg-paper aria-pressed:text-ink"
              onClick={() => setTab(name)}
            >
              <Icon aria-hidden size={19} />
              {label}
            </button>
          ))}
        </div>
        <div className="grid content-start gap-5 overflow-y-auto overscroll-contain bg-paper px-3.5 pt-3.5 pb-5 text-ink">
          {!game.isHost && state && <p className="font-bold text-brick">Bạn đang là khách nên chỉ xem được. Chỉ chủ phòng mới chỉnh được ván đấu.</p>}
          {!desk && tab !== 'INSPECTOR' && <p>Vào một ván rồi mới chỉnh được ván đấu.</p>}
          {tab === 'DICE' && desk && <DiceTab {...desk} />}
          {tab === 'PLAYERS' && desk && <PlayersTab {...desk} />}
          {tab === 'BOARD' && desk && <BoardTab {...desk} isPicking={isPicking} onPicking={setIsPicking} />}
          {tab === 'CARDS' && (
            <>
              {desk && <CardsSection {...desk} />}
              {desk && <ClockSection {...desk} />}
              <SoundSection isMuted={!sound.isOn} />
              {desk && (
                <Group title="Bảng kết quả">
                  <Press onClick={() => setIsPreviewing(true)}>Xem trước bảng GameOver</Press>
                </Group>
              )}
            </>
          )}
          {tab === 'INSPECTOR' && <Inspector game={game} act={act} graphics={graphics} />}
        </div>
        <p role="status" className={`px-3.5 py-2 text-[15px] leading-tight font-bold empty:p-0 ${report?.isError ? 'bg-brick' : ''}`}>
          {report?.text}
        </p>
      </section>
      {isPreviewing && state && (
        <div className="fixed safe-inset z-50">
          {/* Nothing has ended, so both of its buttons only close it. */}
          <GameOverPanel game={{ ...game, leaveRoom: () => setIsPreviewing(false) }} state={ended(state)} onFold={() => setIsPreviewing(false)} />
        </div>
      )}
    </>
  )
}

const ended = (state: GameState): GameState =>
  state.winnerId ? state : { ...state, phase: 'GAME_OVER', winnerId: getFinalRankings(state)[0].id, endReason: 'TIME_UP' }

// ---------- Parts ----------

function HeaderButton({ label, Icon, onClick }: { label: string; Icon: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className="grid size-11 flex-none cursor-pointer place-items-center rounded-md outline-offset-[-3px] focus-visible:outline-brass"
      onClick={onClick}
    >
      <Icon aria-hidden size={20} />
    </button>
  )
}

function Group({ title, columns = 2, children }: { title: string; columns?: 1 | 2 | 3 | 4; children: ReactNode }) {
  const grid = ['', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4'][columns]
  return (
    <section>
      <h3 className="mb-2 border-b-2 border-brass pb-0.5 font-extrabold">{title}</h3>
      <div className={`grid gap-x-2 gap-y-2.5 ${grid}`}>{children}</div>
    </section>
  )
}

function Press(props: { children: ReactNode; onClick: () => void; isOn?: boolean; isWide?: boolean; isGrave?: boolean; disabled?: boolean }) {
  const { children, onClick, isOn, isWide, isGrave, disabled } = props
  return (
    <button
      type="button"
      aria-pressed={isOn}
      disabled={disabled}
      className={`btn btn-switch px-1.5 text-[15px] ${isWide ? 'col-span-full' : ''} ${isGrave ? 'btn-brick' : ''}`}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function Check({ label, isOn, onFlip }: { label: string; isOn: boolean; onFlip: (isOn: boolean) => void }) {
  return (
    <label className="col-span-full flex min-h-9 cursor-pointer items-center justify-between gap-3 leading-tight font-bold">
      {label}
      <input type="checkbox" role="switch" className="switch" checked={isOn} onChange={(e) => onFlip(e.target.checked)} />
    </label>
  )
}

function PlayerPicker({ state, player, onPlayer }: Desk) {
  return (
    <div role="group" aria-label="Người chơi đang chọn" className="col-span-full grid grid-cols-4 gap-2">
      {state.players.map(({ id, name, token, bankrupt }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === player.id}
          disabled={bankrupt}
          title={name}
          className="btn btn-switch min-w-0 flex-col gap-0.5 px-1 text-[13px]"
          onClick={() => onPlayer(id)}
        >
          <TokenFigure token={token} className={`w-9 ${bankrupt ? 'grayscale' : ''}`} />
          <span className="w-full truncate">{name}</span>
        </button>
      ))}
    </div>
  )
}

function TileSelect({ tile, onTile }: Desk) {
  return (
    <select aria-label="Ô trên bàn cờ" className="field col-span-full font-bold tabular-nums" value={tile} onChange={(e) => onTile(Number(e.target.value))}>
      {BOARD.map(({ name }, i) => (
        <option key={i} value={i}>
          {i}. {name}
        </option>
      ))}
    </select>
  )
}

// ---------- Dice and walking ----------

function DiceTab(desk: Desk) {
  const { state, act, player, tile } = desk
  const { riggedDice, riggedDiceLock: isLocked = false, riggedRolls = 1 } = state
  const [faces, setFaces] = useState<[number, number]>(riggedDice ?? [3, 4])
  const [wantsLock, setWantsLock] = useState(isLocked)
  const [hasEvent, setHasEvent] = useState(true)
  const rig = (dice: [number, number], rolls?: number, lock = rolls === undefined && wantsLock) => {
    setFaces(dice)
    act({ type: 'ADMIN_RIG_DICE', dice, lock, rolls }, `ép ${dice[0]} + ${dice[1]}`)
  }
  const { dice } = player
  return (
    <>
      <Group title="Ép xúc xắc" columns={1}>
        <p className={`rounded-md px-3 py-2 leading-tight font-bold tabular-nums ${riggedDice ? 'bg-mahogany text-paper' : 'border border-print'}`}>
          {riggedDice
            ? `Đang ép lượt tới: ${riggedDice[0]} + ${riggedDice[1]}${isLocked ? ', giữ cố định' : riggedRolls > 1 ? `, còn ${riggedRolls} lần đổ` : ''}`
            : 'Không ép, lượt tới đổ ngẫu nhiên.'}
        </p>
        {[0, 1].map((die) => (
          <div key={die} role="group" aria-label={`Viên ${die + 1}`} className="grid grid-cols-6 gap-1.5">
            {PIPS.map((pips) => (
              <button
                key={pips}
                type="button"
                aria-label={`Viên ${die + 1}: ${pips}`}
                aria-pressed={riggedDice?.[die] === pips}
                className="btn btn-switch flex-col gap-0.5 px-0 text-sm tabular-nums"
                onClick={() => rig(die === 0 ? [pips, faces[1]] : [faces[0], pips])}
              >
                <DiceFigure dice={dice} value={pips} className="w-7" />
                {pips}
              </button>
            ))}
          </div>
        ))}
        <Check
          label="Giữ cố định nhiều lượt"
          isOn={wantsLock}
          onFlip={(isOn) => {
            setWantsLock(isOn)
            if (riggedDice) rig(riggedDice, undefined, isOn)
          }}
        />
        <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">
          <Press onClick={() => rig([faces[0], faces[0]])}>Đổ Đôi</Press>
          <Press onClick={() => rig([faces[0], faces[0]], 3)}>Đổ Đôi ×3 (Vào Tù)</Press>
          <Press onClick={() => rig([6, 6])}>Tổng 12</Press>
          <Press onClick={() => act({ type: 'ADMIN_RIG_DICE', dice: null }, 'xúc xắc lại ngẫu nhiên')}>Xóa ép (Ngẫu nhiên)</Press>
        </div>
      </Group>
      <Group title="Dịch chuyển (Teleport)">
        <PlayerPicker {...desk} />
        <TileSelect {...desk} />
        <Check label="Kích hoạt sự kiện ô" isOn={hasEvent} onFlip={setHasEvent} />
        {hasEvent && <Hint>Người được chọn sẽ nhận lượt, rồi mua đất, trả thuê hoặc rút thẻ như vừa đi tới.</Hint>}
        <Press isWide onClick={() => act({ type: 'ADMIN_TELEPORT', playerId: player.id, tileId: tile, triggerLanding: hasEvent }, `${player.name} tới ${BOARD[tile].name}`)}>
          Dịch chuyển ngay
        </Press>
        <Press onClick={() => act({ type: 'ADMIN_FORCE_NEXT_TURN' }, 'chuyển lượt')}>Chuyển lượt ngay</Press>
        <Press onClick={() => act({ type: 'ADMIN_FORCE_NEXT_TURN', targetPlayerId: player.id }, `tới lượt ${player.name}`)}>Trao lượt cho người này</Press>
      </Group>
    </>
  )
}

const Hint = ({ children }: { children: ReactNode }) => <p className="col-span-full text-[15px] leading-snug text-ink-soft">{children}</p>

// ---------- Players ----------

function PlayersTab(desk: Desk) {
  const { state, act, player } = desk
  const { id: playerId, name, cash, inJail, jailCards } = player
  const [amount, setAmount] = useState('')
  const deeds = OWNABLE_TILES.filter((i) => state.properties[i].ownerId === playerId).length
  const add = (delta: number, label: string) => <Press onClick={() => act({ type: 'ADMIN_SET_CASH', playerId, delta }, `${name} ${label}`)}>{label}</Press>
  const setCash = (event: FormEvent) => {
    event.preventDefault()
    act({ type: 'ADMIN_SET_CASH', playerId, amount: Number(amount) }, `${name} có ${money(Number(amount))}`)
  }
  return (
    <>
      <Group title="Người chơi">
        <PlayerPicker {...desk} />
        <Facts
          rows={[
            ['Tiền mặt', money(cash)],
            ['Số đất', deeds],
            ['Trong tù', inJail ? 'Có' : 'Không'],
            ['Giấy Thoát Tù', jailCards.length],
          ]}
        />
      </Group>
      <Group title="Tiền" columns={3}>
        {add(500, '+500k')}
        {add(2000, '+2M')}
        {add(-500, '-500k')}
        <form className="col-span-full flex gap-2" onSubmit={setCash}>
          <input
            aria-label="Số tiền, tính bằng nghìn đồng"
            className="field tabular-nums"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="Nghìn đồng, vd 1500"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <button type="submit" className="btn btn-switch flex-none text-[15px]" disabled={!amount}>
            Đặt tiền
          </button>
        </form>
      </Group>
      <Group title="Tình huống">
        <Press isWide onClick={() => act({ type: 'ADMIN_FORCE_DEBT', playerId, amount: 150 }, `${name} nợ ngân hàng 150k`)}>
          Ép Nợ 150k (Test bán đất)
        </Press>
        <Hint>Ai đang đủ tiền trả sẽ bị lấy hết tiền mặt, để buộc phải bán nhà hoặc thế chấp.</Hint>
        <Press onClick={() => act({ type: 'ADMIN_SET_JAIL', playerId, getOutOfJailCards: jailCards.length + 1 }, `${name} thêm 1 Giấy Thoát Tù`)}>
          +1 Giấy Thoát Tù
        </Press>
        <Press onClick={() => act({ type: 'ADMIN_SET_JAIL', playerId, inJail: !inJail }, `${name} ${inJail ? 'ra' : 'vào'} tù`)}>
          {inJail ? 'Thả Tù' : 'Tống vào Tù'}
        </Press>
        <Press isWide isGrave onClick={() => act({ type: 'ADMIN_FORCE_BANKRUPT', playerId }, `${name} phá sản`)}>
          Ép Phá sản ngay
        </Press>
      </Group>
    </>
  )
}

function Facts({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="col-span-full grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 leading-snug tabular-nums">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt>{label}</dt>
          <dd className="text-right font-extrabold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

// ---------- Board ----------

function BoardTab({ isPicking, onPicking, ...desk }: Desk & { isPicking: boolean; onPicking: (isOn: boolean) => void }) {
  const { state, act, player, tile } = desk
  const place = BOARD[tile]
  const isStreet = place.kind === 'STREET'
  const prop = state.properties[tile]
  const edit = (change: Partial<Extract<AdminAction, { type: 'ADMIN_SET_PROPERTY' }>>, done: string) =>
    act({ type: 'ADMIN_SET_PROPERTY', tileId: tile, ...change }, `${place.name} ${done}`)
  const [hasFestival, isDark] = prop ? [prop.festivalUntil >= state.turn, prop.blackoutUntil >= state.turn] : []
  return (
    <>
      <Group title="Ô đang chọn">
        <TileSelect {...desk} />
        <Check label="Chế độ chấm ô trên 3D" isOn={isPicking} onFlip={onPicking} />
        {isPicking && <Hint>Bấm vào một ô trên bàn cờ để chọn ô đó.</Hint>}
      </Group>
      {prop ? (
        <>
          <Group title="Chủ sở hữu">
            <Press isWide isOn={prop.ownerId === null} onClick={() => edit({ ownerId: null }, 'về ngân hàng')}>
              Ngân hàng
            </Press>
            {state.players
              .filter(({ bankrupt }) => !bankrupt)
              .map(({ id, name, token }) => (
                <Press key={id} isOn={prop.ownerId === id} onClick={() => edit({ ownerId: id }, `thuộc về ${name}`)}>
                  <span aria-hidden className="size-3.5 flex-none rounded-full border border-paper" style={{ background: TOKEN_INK[token].primary }} />
                  <span className="truncate">{name}</span>
                </Press>
              ))}
          </Group>
          <Group title="Cấp nhà" columns={4}>
            {([0, 1, 2, 3] as Level[]).map((level) => (
              <Press key={level} isOn={prop.level === level} disabled={!isStreet} onClick={() => edit({ level }, `lên cấp ${level}`)}>
                {level === 3 ? '3★' : level}
              </Press>
            ))}
          </Group>
          <Group title="Trạng thái" columns={3}>
            <Press isOn={prop.mortgaged} onClick={() => edit({ mortgaged: !prop.mortgaged }, prop.mortgaged ? 'hết thế chấp' : 'bị thế chấp')}>
              Thế chấp
            </Press>
            <Press isOn={hasFestival} onClick={() => edit({ festival: !hasFestival }, hasFestival ? 'hết lễ hội' : 'mở lễ hội')}>
              Lễ Hội x2
            </Press>
            <Press isOn={isDark} onClick={() => edit({ blackout: !isDark }, isDark ? 'có điện lại' : 'cúp điện')}>
              Cúp Điện
            </Press>
          </Group>
        </>
      ) : (
        <p>Ô này không mua bán được, nên không có gì để chỉnh.</p>
      )}
      <Group title="Làm nhanh">
        <PlayerPicker {...desk} />
        <Press
          isWide
          disabled={!isStreet}
          onClick={() =>
            isStreet &&
            act({ type: 'ADMIN_GRANT_MONOPOLY', playerId: player.id, groups: [place.group] }, `${player.name} có ${setOf(tile).map((i) => BOARD[i].name).join(', ')}`)
          }
        >
          Tặng trọn bộ màu của ô này
        </Press>
        <Press isWide onClick={() => act({ type: 'ADMIN_GRANT_MONOPOLY', playerId: player.id, groups: WINNING_GROUPS }, `${player.name} có đủ 3 nhóm màu`)}>
          Tặng 3 nhóm màu (Test thắng)
        </Press>
        {state.rules.survivalMode && <Hint>Ván này chơi sinh tồn nên đủ 3 nhóm màu vẫn chưa thắng.</Hint>}
        <Press isWide onClick={() => act({ type: 'ADMIN_APPLY_PRESET', preset: 'MID_GAME' }, 'dựng kịch bản giữa ván')}>
          Dựng kịch bản giữa ván
        </Press>
        <Press isWide isGrave onClick={() => act({ type: 'ADMIN_APPLY_PRESET', preset: 'RESET_BOARD' }, 'xóa sạch đất và nhà')}>
          Xóa sạch đất/nhà
        </Press>
      </Group>
    </>
  )
}

// ---------- Cards, clocks, sounds ----------

const cardName = ({ id, effect }: Card, state: GameState): string =>
  effect.kind === 'REPAIR' ? 'Trả tiền sửa nhà' : headlineOf({ kind: 'CARD', playerId: '', cardId: id, amount: 0 }, state, '')

function CardsSection(desk: Desk) {
  const { state, act, player } = desk
  const [deck, setDeck] = useState<DeckKind>('CHANCE')
  const [picked, setPicked] = useState<Record<DeckKind, number>>({ CHANCE: 0, FORTUNE: 0 })
  const cards = CARDS.filter((card) => card.deck === deck)
  const card = cards[picked[deck]]
  return (
    <Group title="Kích hoạt thẻ">
      <Press isOn={deck === 'CHANCE'} onClick={() => setDeck('CHANCE')}>
        Cơ Hội
      </Press>
      <Press isOn={deck === 'FORTUNE'} onClick={() => setDeck('FORTUNE')}>
        Khí Vận
      </Press>
      <select
        aria-label="Lá bài"
        className="field col-span-full font-bold"
        value={picked[deck]}
        onChange={(e) => setPicked({ ...picked, [deck]: Number(e.target.value) })}
      >
        {cards.map((option, i) => (
          <option key={option.id} value={i}>
            {i + 1}. {cardName(option, state)}
          </option>
        ))}
      </select>
      <Hint>{card.text}</Hint>
      <PlayerPicker {...desk} />
      <Press isWide onClick={() => act({ type: 'ADMIN_TRIGGER_CARD', playerId: player.id, deck, cardId: card.id }, `${player.name} rút "${cardName(card, state)}"`)}>
        Kích hoạt thẻ ngay
      </Press>
    </Group>
  )
}

function ClockSection({ game, state }: Desk) {
  const { admin, clocksStoppedAt, hasTurnLimit, isHost } = game
  const isStopped = clocksStoppedAt !== null
  const cannotJump = !isHost || state.rules.matchDurationSec === null || state.phase === 'GAME_OVER'
  return (
    <Group title="Đồng hồ">
      <Press isWide isOn={isStopped} disabled={!isHost} onClick={() => admin.pauseTimers(!isStopped)}>
        {isStopped ? 'Tiếp tục đồng hồ' : 'Tạm dừng đồng hồ'}
      </Press>
      <Press disabled={cannotJump} onClick={() => admin.setMatchRemainingSec(10)}>
        Còn 00:10 (Test hết giờ)
      </Press>
      <Press disabled={cannotJump} onClick={() => admin.setMatchRemainingSec(115)}>
        Còn 01:55 (Test &lt;2p)
      </Press>
      <Press isWide disabled={!isHost} onClick={() => admin.setTurnLimit(!hasTurnLimit)}>
        {hasTurnLimit ? 'Tắt tự bỏ lượt 20s' : 'Bật tự bỏ lượt 20s'}
      </Press>
      {isStopped && <Hint>Đồng hồ trận, lượt và đấu giá đều dừng. Máy vẫn đi tiếp khi tới lượt.</Hint>}
    </Group>
  )
}

function SoundSection({ isMuted }: { isMuted: boolean }) {
  const ring = () => {
    playSound('DICE_CREAM')
    playSound('BELL', 1350)
  }
  return (
    <Group title="Nhạc và âm thanh" columns={3}>
      {isMuted && <Hint>Loa của game đang tắt, bật lại mới nghe được.</Hint>}
      <Press onClick={() => playMusic('lobby')}>BGM Lobby</Press>
      <Press onClick={() => playMusic('match')}>BGM Match</Press>
      <Press onClick={() => playMusic(null)}>Tắt nhạc</Press>
      <div className="col-span-full grid grid-cols-2 gap-x-2 gap-y-2.5">
        <Press onClick={() => playSound('OPENING')}>Test Nhạc Khai cuộc</Press>
        <Press onClick={() => playSound('FANFARE')}>Test Nhạc Chiến thắng</Press>
        <Press onClick={ring}>Đổ đôi</Press>
        <Press onClick={() => playSound('DRUM')}>Trống hội</Press>
        <Press onClick={() => playSound('BUILD')}>Mua nhà</Press>
        <Press onClick={() => playSound('RUIN')}>Phá sản</Press>
      </div>
    </Group>
  )
}

// ---------- Inspector ----------

const CONNECTIONS: Record<Multiplayer['status'], string> = {
  IDLE: 'Chưa vào phòng',
  CONNECTING: 'Đang nối',
  ONLINE: 'Đã nối',
  RECONNECTING: 'Đang nối lại',
  OFFLINE: 'Không dùng (chơi với máy)',
}

/** How many pictures of the board have really been drawn during the last second, with everything else that is looked at that often. */
function useEverySecond(): { fps: number | null } {
  // A new object every time, so that the other numbers are up to date even if this one stays the same.
  const [seen, setSeen] = useState<{ fps: number | null }>({ fps: null })
  useEffect(() => {
    let before = { frames: renderStats.read?.().frames, at: performance.now() }
    const timer = setInterval(() => {
      const now = { frames: renderStats.read?.().frames, at: performance.now() }
      const drawn = (now.frames ?? NaN) - (before.frames ?? NaN)
      // A new board starts counting from zero.
      setSeen({ fps: drawn >= 0 ? Math.round((drawn * 1000) / (now.at - before.at)) : null })
      before = now
    }, 1000)
    return () => clearInterval(timer)
  }, [])
  return seen
}

function Inspector({ game, act, graphics }: { game: Multiplayer; act: Desk['act']; graphics: Graphics }) {
  const { state, status, isHost, roomCode, presence, myId } = game
  const { fps } = useEverySecond()
  const drawn = renderStats.read?.()
  const peers = Object.entries(presence).filter(([id, how]) => id !== myId && how === 'ONLINE').length
  const nameOf = (id: string) => state?.players.find((p) => p.id === id)?.name
  return (
    <>
      <Group title="Chỉ số">
        <Facts
          rows={[
            ['FPS', fps ?? (drawn ? '…' : '-')],
            ['Draw calls', drawn?.calls ?? 'Chưa có bàn 3D'],
            ['Geometries', drawn?.geometries ?? '-'],
            ['Tam giác', drawn?.triangles.toLocaleString('vi-VN') ?? '-'],
            ['Textures', drawn?.textures ?? '-'],
            ['PeerJS', CONNECTIONS[status]],
            ['Vai trò', status === 'IDLE' ? '-' : isHost ? 'Host' : 'Guest'],
            ['Mã phòng', roomCode ?? '-'],
            ['Số peer', roomCode ? peers : '-'],
          ]}
        />
        {state && (
          <Facts
            rows={[
              ['phase', state.phase],
              ['turn', state.turn],
              ['doublesCount', state.doublesCount],
              ['eliminatedOrder', state.eliminatedOrder.map(nameOf).join(' → ') || '-'],
            ]}
          />
        )}
      </Group>
      <Group title="Chất lượng đồ họa" columns={3}>
        {QUALITIES.map((quality) => (
          <Press key={quality} isOn={graphics.quality === quality} onClick={() => graphics.setQuality(quality)}>
            {QUALITY_NAMES[quality]}
          </Press>
        ))}
      </Group>
      <AssetCheck />
      <StatsReset game={game} />
      <StateText state={state} act={act} />
    </>
  )
}

function StatsReset({ game }: { game: Multiplayer }) {
  const [isAsking, setIsAsking] = useState(false)
  const { played } = game.stats
  const reset = () => {
    if (isAsking) game.resetStats()
    setIsAsking(!isAsking)
  }
  return (
    <Group title="Thống kê trên máy này" columns={1}>
      <Hint>Ván nào đã chỉnh từ Bảng Quản Trị thì không tính vào tỉ lệ thắng nữa. Nút dưới đây xóa cả những ván chơi thật.</Hint>
      <Press isGrave={isAsking} disabled={!played} onClick={reset}>
        {isAsking && played ? `Bấm lần nữa để xóa hết ${played} trận` : 'Xóa thống kê thắng/thua thử nghiệm'}
      </Press>
    </Group>
  )
}

type Finding = 'REAL' | 'STALE' | 'SPARE' | 'UNKNOWN'
const FILES: [title: string, paths: string[]][] = [
  ['Nhạc nền (ACE-Step)', ['lobby', 'match'].map((name) => `audio/bgm-${name}.mp3`)],
  ['Nhạc hiệu (YuE 2)', JINGLE_NAMES.map((name) => `audio/${name}.mp3`)],
  ['Tiếng động (SFX)', EFFECT_NAMES.map((name) => `audio/${name}.mp3`)],
  ['Linh vật', TOKENS.map((token) => `avatars/${token.toLowerCase()}.webp`)],
  ['Icon', ICON_NAMES.map((name) => `icons/${name}.webp`)],
  ['Mô hình 3D', MODEL_NAMES.map((name) => `models/${name}.glb`)],
  ['Tranh thẻ (tùy chọn)', CARD_NAMES.map((name) => `cards/${name}.webp`)],
]
const VERDICTS: Record<Finding, { text: string; ink: string }> = {
  REAL: { text: '✓ Đã có file thật', ink: 'text-leaf' },
  STALE: { text: '• Có file nhưng phải build lại mới dùng', ink: 'text-[#8a5a00]' },
  SPARE: { text: '• Đang dùng bản vẽ dự phòng', ink: 'text-[#8a5a00]' },
  UNKNOWN: { text: '? Không hỏi được máy chủ', ink: 'text-brick' },
}

/** Portraits may be PNGs as well. */
const spellingsOf = (path: string) => (path.startsWith('avatars/') ? [path, path.replace('.webp', '.png')] : [path])

async function lookFor(path: string): Promise<Finding> {
  try {
    for (const spelling of spellingsOf(path)) {
      const { ok, headers } = await fetch(`./${spelling}`, { method: 'HEAD', cache: 'no-store' })
      // A host for apps of a single page answers with that page wherever there is no file.
      if (ok && !headers.get('content-type')?.includes('text/html')) return dropIn(spelling) ? 'REAL' : 'STALE'
    }
    return 'SPARE'
  } catch {
    return 'UNKNOWN'
  }
}

function AssetCheck() {
  const [findings, setFindings] = useState<Map<string, Finding> | 'LOOKING' | null>(null)
  const look = async () => {
    setFindings('LOOKING')
    const paths = FILES.flatMap(([, group]) => group)
    setFindings(new Map(await Promise.all(paths.map(async (path) => [path, await lookFor(path)] as const))))
  }
  const countReal = (all: Finding[]) => `${all.filter((finding) => finding === 'REAL').length}/${all.length}`
  return (
    <Group title="File trong public/" columns={1}>
      <Press disabled={findings === 'LOOKING'} onClick={look}>
        {findings === 'LOOKING' ? 'Đang kiểm tra…' : 'Kiểm tra Asset'}
      </Press>
      {findings instanceof Map && (
        <>
          <p className="font-bold tabular-nums">{countReal([...findings.values()])} file thật</p>
          {FILES.map(([title, paths]) => (
            <div key={title}>
              <h4 className="flex justify-between gap-2 pb-1 font-extrabold tabular-nums">
                {title} <span>{countReal(paths.map((path) => findings.get(path)!))}</span>
              </h4>
              <ul className="grid gap-1.5">
                {paths.map((path) => {
                  const finding = findings.get(path)!
                  const { text, ink } = VERDICTS[finding]
                  return (
                    <li key={path} className="border-b border-print pb-1 text-[15px] leading-tight">
                      <span className="block break-words">{path}</span>
                      <b className={ink}>{path.startsWith('audio/') && finding === 'SPARE' ? '• Đang dùng âm thanh có sẵn' : text}</b>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </Group>
  )
}

function StateText({ state, act }: { state: GameState | null; act: Desk['act'] }) {
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const copy = async () => {
    const json = JSON.stringify(state)
    try {
      await navigator.clipboard.writeText(json)
      setNote('Đã sao chép.')
    } catch {
      // The clipboard API is missing on plain http, such as the dev server opened from a phone.
      setText(json)
      setNote('Trình duyệt không cho sao chép tự động. Bạn tự chép đoạn chữ bên dưới nhé.')
    }
  }
  const load = () => {
    try {
      const loaded: unknown = JSON.parse(text)
      setNote(null)
      act({ type: 'ADMIN_LOAD_STATE', state: loaded }, 'nạp thế cờ')
    } catch {
      setNote('Đoạn này không phải JSON, có thể bị chép thiếu.')
    }
  }
  return (
    <Group title="Lưu và nạp thế cờ">
      <Press isWide disabled={!state || state.phase === 'LOBBY'} onClick={copy}>
        Copy State JSON
      </Press>
      <textarea
        aria-label="State JSON"
        className="field col-span-full h-24 resize-y text-base"
        placeholder="Dán State JSON vào đây"
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Press isWide disabled={!text.trim()} onClick={load}>
        Nạp State JSON
      </Press>
      <p role="status" className="col-span-full text-[15px] font-bold empty:hidden">
        {note}
      </p>
    </Group>
  )
}
