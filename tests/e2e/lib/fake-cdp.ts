import http from 'node:http'

/**
 * A scripted Page.navigate result.
 * `frameUrl` null skips the commit event, undefined commits the requested URL.
 */
export interface FakeNavigate {
  errorText?: string
  frameUrl?: string | null
}

export interface FakeOptions {
  firesFrameNavigated?: boolean
  frameSessionId?: string
  navigateResult?: Record<string, unknown>
  navigates?: FakeNavigate[]
  pollOrigin?: boolean
  requestUrl?: string
}

type Listener = (event?: unknown, sessionId?: string) => void

/**
 * Minimal CDP socket for the navigateForOrigin tests.
 * It records every navigation and can answer them in sequence.
 */
export class FakeCdp {
  readonly listeners = new Map<string, Listener[]>()
  readonly throttleRate = 1
  isPageEnabled = false
  isNetworkEnabled = false
  isPageEnabledAtNavigate = false
  isNetworkEnabledAtNavigate = false
  frameListenersAtNavigate = -1
  currentUrl = 'about:blank'
  readonly navigateCalls: string[] = []
  readonly requestUrl: string
  private navigateIndex = 0
  private readonly firesFrameNavigated: boolean
  private readonly frameSessionId: string | undefined
  private readonly navigateResult: Record<string, unknown>
  private readonly navigates: FakeNavigate[]
  private readonly pollOrigin: boolean

  constructor(options: FakeOptions) {
    this.firesFrameNavigated = options.firesFrameNavigated ?? true
    this.frameSessionId = options.frameSessionId
    this.navigateResult = options.navigateResult ?? {}
    this.navigates = options.navigates ?? []
    this.pollOrigin = options.pollOrigin ?? true
    this.requestUrl = options.requestUrl ?? 'http://127.0.0.1/app.js'
  }

  on(method: string, listener: Listener): () => void {
    const current = this.listeners.get(method) ?? []

    this.listeners.set(method, [...current, listener])

    return () => {
      this.listeners.set(
        method,
        (this.listeners.get(method) ?? []).filter((entry) => {
          return entry !== listener
        }),
      )
    }
  }

  emit(method: string, event?: unknown, sessionId = this.frameSessionId): void {
    for (const listener of this.listeners.get(method) ?? []) {
      listener(event, sessionId)
    }
  }

  async send(method: string, params?: unknown): Promise<unknown> {
    if (method === 'Page.enable') {
      this.isPageEnabled = true

      return {}
    }

    if (method === 'Network.enable') {
      this.isNetworkEnabled = true

      return {}
    }

    if (method === 'Page.navigate') {
      return this.navigate(params)
    }

    if (method === 'Runtime.evaluate') {
      const expression = (params as { expression?: string } | undefined)?.expression ?? ''

      return { result: { value: this.evaluateExpression(expression) } }
    }

    if (method === 'Target.getTargets') {
      return { targetInfos: [] }
    }

    if (method === 'Target.getTargetInfo') {
      return { targetInfo: { type: 'page', url: this.currentUrl, attached: true } }
    }

    return {}
  }

  private navigate(params?: unknown): Record<string, unknown> {
    this.captureNavigateState()

    const url = (params as { url?: string } | undefined)?.url ?? ''

    this.navigateCalls.push(url)
    this.emitPendingRequest()

    const entry = this.navigates[this.navigateIndex]

    this.navigateIndex += 1
    this.commitFrame(entry, url)

    return this.navigateResultFor(entry)
  }

  private captureNavigateState(): void {
    this.isPageEnabledAtNavigate = this.isPageEnabled
    this.isNetworkEnabledAtNavigate = this.isNetworkEnabled
    this.frameListenersAtNavigate = (this.listeners.get('Page.frameNavigated') ?? []).length
  }

  private emitPendingRequest(): void {
    this.emit('Network.requestWillBeSent', {
      requestId: 'thumb-1',
      type: 'Image',
      request: { url: this.requestUrl },
      initiator: { type: 'parser' },
    })
  }

  private commitFrame(entry: FakeNavigate | undefined, url: string): void {
    if (!this.firesFrameNavigated || entry?.frameUrl === null) {
      return
    }

    const frameUrl = entry?.frameUrl ?? url
    const committedUrl = frameUrl.startsWith('/') ? new URL(frameUrl, url).toString() : frameUrl

    this.currentUrl = committedUrl
    this.emit('Page.frameNavigated', { frame: { id: 'main', url: committedUrl } })
  }

  private navigateResultFor(entry: FakeNavigate | undefined): Record<string, unknown> {
    if (entry === undefined) {
      return this.navigateResult
    }

    return entry.errorText === undefined ? {} : { errorText: entry.errorText }
  }

  private evaluateExpression(expression: string): unknown {
    if (expression.includes('location.origin') && expression.includes('interactive')) {
      return this.pollOrigin
    }

    if (expression === 'document.readyState') {
      return 'interactive'
    }

    return false
  }
}

export interface FakeCdpFrame {
  id: number
  method: string
  params: Record<string, unknown>
}

type FrameHandler = (frame: FakeCdpFrame, reply: (result: unknown) => void) => void

/**
 * WebSocket stand-in for the CdpSocket send tests.
 * The handler decides when a frame gets its reply, so a frame can stay pending.
 */
export class FakeCdpSocket {
  readonly sent: FakeCdpFrame[] = []
  private messageListener: ((event: { data: string }) => void) | null = null
  private readonly handler: FrameHandler

  constructor(handler: FrameHandler = () => {}) {
    this.handler = handler
  }

  addEventListener(type: string, listener: (event: { data: string }) => void): void {
    if (type === 'message') {
      this.messageListener = listener
    }
  }

  send(data: string): void {
    const frame = JSON.parse(data) as FakeCdpFrame

    this.sent.push(frame)

    this.handler(frame, (result) => {
      this.reply(frame.id, result)
    })
  }

  close(): void {}

  reply(id: number, result: unknown): void {
    this.messageListener?.({ data: JSON.stringify({ id, result }) })
  }
}

interface HealthServer {
  url: string
  close: () => Promise<void>
}

async function healthServer(): Promise<HealthServer> {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end('{}')
  })

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve()
    })
  })

  const address = server.address()

  if (address === null || typeof address === 'string') {
    throw new Error('health server did not listen on a port')
  }

  return {
    url: `http://127.0.0.1:${String(address.port)}/`,
    close: () => {
      return new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error)

            return
          }

          resolve()
        })
      })
    },
  }
}

/**
 * Runs the case against a fresh fake socket and a local health server.
 */
export async function withFake(
  options: FakeOptions,
  run: (fake: FakeCdp, url: string) => Promise<void>,
): Promise<void> {
  const server = await healthServer()
  const fake = new FakeCdp(options)

  try {
    await run(fake, server.url)
  } finally {
    await server.close()
  }
}
