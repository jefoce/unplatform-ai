import http from 'node:http'

import { describe, expect, it } from 'vitest'

import { PageDriver } from './e2e/lib/cdp.mjs'

type Listener = (event?: unknown) => void

interface FakeOptions {
  firesFrameNavigated: boolean
  requestUrl?: string
}

class FakeCdp {
  readonly listeners = new Map<string, Listener[]>()
  isPageEnabled = false
  isNetworkEnabled = false
  isPageEnabledAtNavigate = false
  isNetworkEnabledAtNavigate = false
  frameListenersAtNavigate = -1
  readonly firesFrameNavigated: boolean
  readonly requestUrl: string

  constructor(options: FakeOptions) {
    this.firesFrameNavigated = options.firesFrameNavigated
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

  emit(method: string, event?: unknown): void {
    for (const listener of this.listeners.get(method) ?? []) {
      listener(event)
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
      this.navigate(params)

      return {}
    }

    if (method === 'Runtime.evaluate') {
      const expression = (params as { expression?: string } | undefined)?.expression ?? ''

      return { result: { value: evaluateExpression(expression) } }
    }

    return {}
  }

  private navigate(params?: unknown): void {
    this.isPageEnabledAtNavigate = this.isPageEnabled
    this.isNetworkEnabledAtNavigate = this.isNetworkEnabled
    this.frameListenersAtNavigate = (this.listeners.get('Page.frameNavigated') ?? []).length

    this.emit('Network.requestWillBeSent', {
      requestId: 'thumb-1',
      type: 'Image',
      request: { url: this.requestUrl },
      initiator: { type: 'parser' },
    })

    if (!this.firesFrameNavigated) {
      return
    }

    const url = (params as { url?: string } | undefined)?.url ?? ''

    this.emit('Page.frameNavigated', { frame: { id: 'main', url } })
  }
}

function evaluateExpression(expression: string): unknown {
  if (expression.includes('location.origin') && expression.includes('interactive')) {
    return true
  }

  if (expression === 'document.readyState') {
    return 'interactive'
  }

  return false
}

async function healthServer(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end('{}')
  })

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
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

async function withFake(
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

describe('navigateForOrigin', () => {
  it('establishes the origin on frameNavigated while the document stays interactive', async () => {
    await withFake({ firesFrameNavigated: true }, async (fake, url) => {
      const driver = new PageDriver(fake)

      await expect(driver.navigateForOrigin(url, 0)).resolves.toBeUndefined()

      expect(fake.isPageEnabledAtNavigate).toBe(true)
      expect(fake.isNetworkEnabledAtNavigate).toBe(true)
      expect(fake.frameListenersAtNavigate).toBe(1)
    })
  }, 2_000)

  it('establishes the origin by polling when frameNavigated is missed', async () => {
    await withFake({ firesFrameNavigated: false }, async (fake, url) => {
      const driver = new PageDriver(fake)

      await expect(driver.navigateForOrigin(url, 0)).resolves.toBeUndefined()
    })
  }, 2_000)

  it('records the pending requests when the document never completes', async () => {
    await withFake({ firesFrameNavigated: true }, async (fake, url) => {
      const driver = new PageDriver(fake)

      await driver.navigateForOrigin(url, 20)

      await new Promise((resolve) => {
        setTimeout(resolve, 60)
      })

      const stalled = driver.stalledLoad

      expect(stalled?.readyState).toBe('interactive')
      expect(stalled?.pending[0]?.url).toBe(fake.requestUrl)
    })
  }, 2_000)
})
