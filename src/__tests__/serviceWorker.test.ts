import { describe, expect, it } from 'vitest'
import code from '../../public/sw.js?raw'

const HOME = 'https://game.test'

/** The service worker of a build, with whatever the network answers. */
function start(network: (url: string) => Response | null) {
  const kept = new Map<string, Response>()
  const listeners: Record<string, (event: object) => void> = {}
  const urlOf = (request: Request | string) => new URL(typeof request === 'string' ? request : request.url, HOME).href
  const match = async (request: Request | string) => kept.get(urlOf(request))?.clone()
  const caches = { match, keys: async () => [], open: async () => ({ match, put: async (request: Request, response: Response) => void kept.set(urlOf(request), response) }) }
  const fetch = async (request: Request) => network(request.url) ?? Promise.reject(new TypeError('offline'))
  const self = { location: new URL(`${HOME}/sw.js?1`), addEventListener: (type: string, listener: () => void) => (listeners[type] = listener) }
  new Function('self', 'caches', 'fetch', code)(self, caches, fetch)
  /** Null when it leaves the request alone. */
  const ask = async (url: string, init?: RequestInit) => {
    const answers: Promise<Response>[] = []
    const request = new Request(new URL(url, HOME), init)
    listeners.fetch({ request, respondWith: (response: Promise<Response>) => answers.push(response) })
    return answers.length > 0 ? await answers[0] : null
  }
  return { ask, kept }
}

const file = (body: string, type = 'text/javascript') => new Response(body, { headers: { 'content-type': type } })

describe('the service worker', () => {
  it('keeps its hands off other servers, off anything that is sent, and off music in pieces', async () => {
    const { ask, kept } = start(() => file('x'))
    expect(await ask('https://0.peerjs.com/peerjs/id?ts=1')).toBeNull()
    expect(await ask('https://elsewhere.test/api')).toBeNull()
    expect(await ask('/assets/a.js', { method: 'POST' })).toBeNull()
    expect(await ask('/audio/bgm-match.mp3', { headers: { range: 'bytes=0-' } })).toBeNull()
    expect(kept.size).toBe(0)
  })

  it('has the files of the build at once, and the others as long as there is no network', async () => {
    let answer: string | null = 'first'
    const { ask } = start(() => (answer === null ? null : file(answer)))
    const read = async (url: string) => (await ask(url))!.text()
    await read('/assets/a-1.js')
    await read('/icons/a.webp')
    answer = 'second'
    expect(await read('/assets/a-1.js')).toBe('first')
    expect(await read('/icons/a.webp')).toBe('second')
    answer = null
    expect(await read('/icons/a.webp')).toBe('second')
    await expect(ask('/icons/never-seen.webp')).rejects.toThrow('offline')
  })

  it('does not keep the page that a host sends instead of a missing file', async () => {
    const { ask, kept } = start(() => file('<!doctype html>', 'text/html; charset=utf-8'))
    await ask('/assets/gone.js')
    expect(kept.size).toBe(0)
  })
})
