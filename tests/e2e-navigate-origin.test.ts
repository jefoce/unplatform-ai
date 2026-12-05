import http from 'node:http'

import { describe, expect, it } from 'vitest'

import { PageDriver } from './e2e/lib/cdp.mjs'

type Listener = () => void

class FakeCdp {
  readonly listeners = new Map<string, Listener[]>()
  isPageEnabled = false
  isPageEnabledAtNavigate = false
  listenerCountAtNavigate = -1
  firesLoadEvent = true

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

  async send(method: string): Promise<unknown> {
    if (method === 'Page.enable') {
      this.isPageEnabled = true

      return {}
    }

    if (method === 'Page.navigate') {
      this.isPageEnabledAtNavigate = this.isPageEnabled
      this.listenerCountAtNavigate = (this.listeners.get('Page.loadEventFired') ?? []).length

      if (this.firesLoadEvent) {
        for (const listener of this.listeners.get('Page.loadEventFired') ?? []) {
          listener()
        }
      }

      return {}
    }

    if (method === 'Runtime.evaluate') {
      return { result: { value: true } }
    }

    return {}
  }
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
  hasLoadEvent: boolean,
  run: (fake: FakeCdp, url: string) => Promise<void>,
): Promise<void> {
  const server = await healthServer()
  const fake = new FakeCdp()

  fake.firesLoadEvent = hasLoadEvent

  try {
    await run(fake, server.url)
  } finally {
    await server.close()
  }
}

describe('navigateForOrigin', () => {
  it('enables Page and registers the load waiter before navigating', async () => {
    await withFake(true, async (fake, url) => {
      const driver = new PageDriver(fake)

      await expect(driver.navigateForOrigin(url)).resolves.toBeUndefined()

      expect(fake.isPageEnabledAtNavigate).toBe(true)
      expect(fake.listenerCountAtNavigate).toBe(1)
    })
  })

  it('falls back to the ready state when the load event never fires', async () => {
    await withFake(false, async (fake, url) => {
      const driver = new PageDriver(fake)

      await expect(driver.navigateForOrigin(url)).resolves.toBeUndefined()
    })
  }, 2_000)
})
