import { Peer, type DataConnection } from 'peerjs'
import { randomId, type GuestMessage, type Heartbeat, type HostMessage, type Link } from './protocol'

const SERVER = '0.peerjs.com'
const OPTIONS = {
  host: SERVER,
  secure: true,
  pingInterval: 5_000,
  /** Has PeerJS print its errors and warnings in the console. */
  debug: 2,
  /**
   * Players connect to each other directly. The TURN relays in PeerJS's defaults no longer exist
   * (checked in December 2026), so on networks that only allow relayed traffic the game cannot
   * connect. A relay would have to be added here.
   */
  config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] },
}
const PEER_PREFIX = 'cotyphuvn-'
/** No vowels, D or W: with Vietnamese typing switched on, AA becomes Â, DD becomes Đ and W becomes Ư. */
const CODE_LETTERS = 'BCFGHJKLMNPQRSTVXZ'
/** PeerJS sets no limit of its own, and browsers take minutes to give up on a server that stays silent. */
const ANSWER_MS = 8_000
/** Doubles with every failure, up to the limit: the PeerJS server blocks whoever asks too often. */
const RETRY_MS = 2_000
const MAX_RETRY_MS = 10_000
/** Enough for a slow phone, and for a host who is reloading or looking at another app for a moment. */
const DIAL_MS = 15_000
/** The PeerJS server drops calls for a room that is not there right now, mostly without a word. */
const RECALL_MS = 3_000
const PING_MS = 3_000
/** Left to itself, WebRTC can take half a minute to notice that the other side is gone. */
const SILENCE_MS = 10_000

type Timer = ReturnType<typeof setTimeout>

export type Failure =
  /** The PeerJS server, which introduces players to each other, turned us away or stayed silent. */
  | 'NO_SERVER'
  /** Nobody answers under this code. */
  | 'NOT_FOUND'
  /** The room was found, but the network does not let us talk to it. */
  | 'UNREACHABLE'
  /** This browser has no WebRTC, so trying again is pointless. */
  | 'UNSUPPORTED'

/** No event fires after this call. A delay leaves time for the last messages to get out. */
export type HangUp = (afterMs?: number) => void

export interface RoomEvents {
  /** The room can be found under this code: for the first time, or again after an outage. */
  onOpen(roomCode: string): void
  /** Nobody can find the room until the next onOpen. Guests who are in stay connected. */
  onOutage(cause: string): void
  /** Comes before the onOutage if somebody else holds the code of a room that friends know. */
  onTaken(): void
  onMessage(link: Link<HostMessage>, raw: unknown): void
  onDrop(link: Link<HostMessage>): void
  /** The room could not be opened. Nothing else will come from it. */
  onEnd(failure: Failure, cause: string): void
}

export interface GuestEvents {
  onOpen(link: Link<GuestMessage>): void
  onMessage(raw: unknown): void
  onPing(ms: number): void
  /** The attempt failed or the connection broke. Nothing else will come from it. */
  onEnd(failure: Failure, cause?: string): void
}

const randomRoomCode = (): string =>
  Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('')

/** An error of PeerJS, or our own words for a server that says nothing at all. */
interface Trouble {
  type: string
  message: string
}
const NO_ANSWER: Trouble = { type: 'timeout', message: `${SERVER} không trả lời sau ${ANSWER_MS / 1000} giây.` }

/** Prints the error, and returns the same words for the player to see. */
function report({ type, message }: Trouble): string {
  const cause = message ? `${type}: ${message}` : type
  console.error(`[PeerJS] ${cause}`)
  return cause
}

/**
 * Host side. Claims the room's peer id and keeps it registered through server outages.
 * A new room (`savedCode` null) moves to another code when its code turns out to be taken, and
 * ends with the first other error: nobody is waiting for it yet, except the player who wants to
 * know what is going on.
 */
export function openRoom(savedCode: string | null, events: RoomEvents): HangUp {
  let on: RoomEvents | null = events
  let roomCode = savedCode ?? randomRoomCode()
  /** Friends may have the code. */
  let isKnown = savedCode !== null
  let peer: Peer | undefined
  let lastType = ''
  let lastCause = ''
  let retryMs = RETRY_MS
  /** Runs while the server owes us an answer, and between two attempts. */
  let timer: Timer | undefined

  const hangUp: HangUp = (afterMs = 0) => {
    on = null
    clearTimeout(timer)
    destroyLater(peer, afterMs)
  }
  const note = (trouble: Trouble) => {
    lastType = trouble.type
    lastCause = report(trouble)
  }

  const attempt = () => {
    timer = setTimeout(() => {
      note(NO_ANSWER)
      peer?.disconnect()
    }, ANSWER_MS)
    // PeerJS destroys a peer that was refused before it ever had its id. Any other one goes on,
    // and with it the connections to the guests.
    if (peer && !peer.destroyed) peer.reconnect()
    else register()
  }

  const register = () => {
    peer = new Peer(PEER_PREFIX + roomCode, OPTIONS)
    peer.on('open', () => {
      clearTimeout(timer)
      isKnown = true
      retryMs = RETRY_MS
      on?.onOpen(roomCode)
    })
    peer.on('connection', (conn) => {
      // The guest picks the format, and others can carry more than plain JSON.
      if (conn.serialization !== 'json') return conn.close()
      conn.on('open', () => {
        const link: Link<HostMessage> = keepAlive(conn, {
          onMessage: (raw) => on?.onMessage(link, raw),
          onClose: () => on?.onDrop(link),
        })
      })
    })
    peer.on('error', note)
    // Comes after every error that costs us the server. The others concern a single guest.
    peer.on('disconnected', () => {
      const listener = on
      if (!listener) return
      if (lastType === 'unavailable-id' && !isKnown) {
        roomCode = randomRoomCode()
        return register() // within the same time limit
      }
      clearTimeout(timer)
      const isUnsupported = lastType === 'browser-incompatible'
      if (isUnsupported || !isKnown) {
        hangUp()
        return listener.onEnd(isUnsupported ? 'UNSUPPORTED' : 'NO_SERVER', lastCause)
      }
      if (lastType === 'unavailable-id') listener.onTaken()
      on?.onOutage(lastCause)
      if (!on) return // called off by one of these two
      timer = setTimeout(attempt, retryMs)
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS)
    })
  }
  attempt()
  return hangUp
}

/** Guest side. One attempt to reach a room, lasting for as long as the connection does. */
export function dialRoom(roomCode: string, events: GuestEvents): HangUp {
  let on: GuestEvents | null = events
  let isConnected = false
  const calls: DataConnection[] = []
  const isAnswered = () => calls.some((conn) => conn.peerConnection?.remoteDescription)
  // With an id of its own, it need not ask the server for one first.
  const peer = new Peer(randomId(), OPTIONS)

  const hangUp: HangUp = (afterMs = 0) => {
    on = null
    clearTimeout(serverLimit)
    clearTimeout(limit)
    clearInterval(recall)
    destroyLater(peer, afterMs)
  }
  const end = (failure: Failure, cause?: string) => {
    const listener = on
    hangUp()
    listener?.onEnd(failure, cause)
  }
  const serverLimit = setTimeout(() => end('NO_SERVER', report(NO_ANSWER)), ANSWER_MS)
  // Runs until the host says something: a connection alone does not mean that anyone is home.
  const limit = setTimeout(() => end(isAnswered() ? 'UNREACHABLE' : 'NOT_FOUND'), DIAL_MS)
  const recall = setInterval(() => peer.open && !isAnswered() && call(), RECALL_MS)

  const call = () => {
    const conn = peer.connect(PEER_PREFIX + roomCode, { reliable: true, serialization: 'json' })
    calls.push(conn)
    conn.on('open', () => {
      isConnected = true
      clearInterval(recall)
      // When answers are slow, another call may be about to get through as well.
      for (const other of calls) if (other !== conn) other.close()
      const link: Link<GuestMessage> = keepAlive(conn, {
        onMessage: (raw) => {
          clearTimeout(limit)
          on?.onMessage(raw)
        },
        onPing: (ms) => on?.onPing(ms),
        onClose: () => end('UNREACHABLE'),
      })
      on?.onOpen(link)
    })
    conn.on('error', (error) => isConnected || end('UNREACHABLE', report(error)))
  }
  peer.on('open', () => {
    clearTimeout(serverLimit)
    call()
  })
  // PeerJS never disconnects from the server without an error first, so this covers that event too.
  peer.on('error', (error) => {
    const cause = report(error)
    // The PeerJS server only introduces the two sides, so losing it later on does not matter.
    // Hearing that the room is missing does not either: its host may be back for the next call.
    if (isConnected || error.type === 'peer-unavailable') return
    if (error.type === 'browser-incompatible') end('UNSUPPORTED', cause)
    else end(error.type === 'webrtc' ? 'UNREACHABLE' : 'NO_SERVER', cause)
  })
  return hangUp
}

function destroyLater(peer: Peer | undefined, afterMs: number): void {
  if (afterMs > 0) setTimeout(() => peer?.destroy(), afterMs)
  else peer?.destroy()
}

/** Answers and sends heartbeats on an open connection, and closes it when the other side falls silent. */
function keepAlive<Out>(
  conn: DataConnection,
  on: { onMessage(raw: unknown): void; onClose(): void; onPing?(ms: number): void },
): Link<Out> {
  const send = (message: Out | Heartbeat) => {
    if (conn.open) void conn.send(message)
  }
  let lastHeard = Date.now()
  let lastCheck = lastHeard
  const timer = setInterval(() => {
    const now = Date.now()
    // Checks this far apart mean that this tab was asleep, which says nothing about the other side:
    // it still gets the time to answer one ping.
    if (now - lastCheck > PING_MS * 2) lastHeard = now - SILENCE_MS + PING_MS / 2
    lastCheck = now
    if (now - lastHeard > SILENCE_MS) conn.close()
    else send({ type: 'PING', sentAt: now })
  }, PING_MS)

  conn.on('data', (raw) => {
    lastHeard = Date.now()
    const { type, sentAt } = (raw ?? {}) as Partial<Heartbeat>
    if (type === 'PING') send({ type: 'PONG', sentAt: Number(sentAt) })
    else if (type === 'PONG') on.onPing?.(Date.now() - Number(sentAt))
    else on.onMessage(raw)
  })
  conn.on('close', () => {
    clearInterval(timer)
    on.onClose()
  })
  // Closing follows by itself where needed. A message over PeerJS's size limit ends up here too.
  conn.on('error', report)

  return {
    send,
    close(lastWord) {
      send(lastWord)
      // Has the other end close the connection, which it does after reading everything before this.
      if (conn.open) conn.close({ flush: true })
    },
  }
}
