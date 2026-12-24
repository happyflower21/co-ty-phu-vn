// An in-memory stand-in for the parts of PeerJS 1.5 that peerManager.ts uses, driven by fake timers.
// It copies what the real source does, including the unfriendly parts.

const LATENCY_MS = 20
const JSON_LIMIT = 16300

type Handler = (payload?: unknown) => void

class Emitter {
  private readonly handlers = new Map<string, Handler[]>()

  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler])
    return this
  }

  emit(event: string, payload?: unknown): void {
    for (const handler of this.handlers.get(event) ?? []) handler(payload)
  }
}

export class FakeConnection extends Emitter {
  open = false
  isClosed = false
  /** The network under it is gone, and neither side has been told. */
  isDead = false
  other!: FakeConnection
  readonly serialization: string
  readonly received: unknown[] = []
  readonly peerConnection: { remoteDescription: object | null } = { remoteDescription: null }

  constructor(serialization = 'binary') {
    super()
    this.serialization = serialization
  }

  send(message: unknown): void {
    const json = JSON.stringify(message)
    if (!this.open) return this.emit('error', { type: 'not-open-yet', message: json })
    if (new TextEncoder().encode(json).length >= JSON_LIMIT) return this.emit('error', { type: 'message-too-big', message: '' })
    setTimeout(() => {
      // Closing abruptly loses whatever is still on its way.
      if (this.open && !this.isDead) this.other.arrive(JSON.parse(json))
    }, LATENCY_MS)
  }

  close(options?: { flush?: boolean }): void {
    if (options?.flush) return this.send({ __peerData: { type: 'close' } })
    this.isClosed = true
    if (!this.open) return
    this.open = false
    this.emit('close')
    if (!this.isDead) setTimeout(() => this.other.close(), LATENCY_MS)
  }

  arrive(message: { __peerData?: { type: string } } | null): void {
    if (!this.open) return
    if (message?.__peerData?.type === 'close') return this.close()
    this.received.push(message)
    this.emit('data', message)
  }
}

/** The PeerJS server: who can be found under which id. */
export const server = {
  /** Down means that it turns everybody away at once. */
  isUp: true,
  /** Takes the connection, and then never says a word. */
  isSilent: false,
  /** How often anyone asked it to be registered. */
  requests: 0,
  /** The real one does so at times, and at other times keeps quiet. */
  reportsMissing: false,
  answerMs: LATENCY_MS,
  /** Firewalls: people find each other, but no connection comes about. */
  isBlocked: false,
  peers: new Map<string, FakePeer>(),
}

let guestCount = 0

export class FakePeer extends Emitter {
  static readonly all: FakePeer[] = []

  readonly id: string
  open = false
  destroyed = false
  disconnected = false
  readonly connections: FakeConnection[] = []
  /** Whether a refusal merely disconnects this peer. The first one ever destroys it. */
  private hasLastId = false

  constructor(id = `guest-${++guestCount}`) {
    super()
    this.id = id
    FakePeer.all.push(this)
    this.register()
  }

  private register(): void {
    server.requests++
    if (server.isSilent) return
    setTimeout(() => {
      if (this.disconnected) return
      if (!server.isUp) return this.fail('network', 'Lost connection to server.')
      if (server.peers.has(this.id)) return this.fail('unavailable-id', `ID "${this.id}" is taken`)
      server.peers.set(this.id, this)
      this.open = this.hasLastId = true
      this.emit('open', this.id)
    }, LATENCY_MS)
  }

  /** The server connection breaks, as opposed to the connections with other players. */
  fail(type: string, message: string): void {
    this.emit('error', { type, message })
    if (this.hasLastId || type === 'network') this.disconnect()
    else this.destroy()
  }

  disconnect(): void {
    if (this.disconnected) return
    this.disconnected = this.hasLastId = true
    this.open = false
    if (server.peers.get(this.id) === this) server.peers.delete(this.id)
    this.emit('disconnected', this.id)
  }

  reconnect(): void {
    if (this.destroyed) throw new Error('This peer has already been destroyed.')
    this.disconnected = false
    this.register()
  }

  destroy(): void {
    if (this.destroyed) return
    this.disconnect()
    for (const connection of this.connections) connection.close()
    this.destroyed = true
    this.emit('close')
  }

  connect(id: string, options: { serialization?: string; reliable?: boolean }): FakeConnection {
    if (!options.reliable) throw new Error('Without `reliable`, PeerJS delivers messages out of order.')
    const here = new FakeConnection(options.serialization)
    this.connections.push(here)
    setTimeout(() => {
      const host = server.peers.get(id)
      if (!host) {
        if (server.reportsMissing) this.emit('error', { type: 'peer-unavailable', message: id })
        return
      }
      if (host.destroyed) return // the server has not noticed yet, and sends the call into the void
      here.peerConnection.remoteDescription = {}
      if (server.isBlocked) return
      const there = new FakeConnection(options.serialization)
      host.connections.push(there)
      here.other = there
      there.other = here
      host.emit('connection', there)
      setTimeout(() => {
        if (here.isClosed) return
        for (const side of [there, here]) {
          side.open = true
          side.emit('open')
        }
      }, LATENCY_MS)
    }, server.answerMs)
    return here
  }
}

export function resetNetwork(): void {
  Object.assign(server, { isUp: true, isSilent: false, requests: 0, reportsMissing: false, isBlocked: false, answerMs: LATENCY_MS })
  server.peers.clear()
  FakePeer.all.length = 0
}

export class FakeStorage {
  private readonly items = new Map<string, string>()

  get length(): number {
    return this.items.size
  }
  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null
  }
  getItem(key: string): string | null {
    return this.items.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value)
  }
  removeItem(key: string): void {
    this.items.delete(key)
  }
  clear(): void {
    this.items.clear()
  }
}
