// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

const PENDING = Symbol('pending')

async function settleState(promise: Promise<unknown>): Promise<unknown> {
  const timeout = new Promise<symbol>((resolve) => {
    setTimeout(() => {
      resolve(PENDING)
    }, 50)
  })

  return Promise.race([
    promise.then(
      () => {
        return 'resolved'
      },
      () => {
        return 'rejected'
      },
    ),
    timeout,
  ])
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('jsdom default fetch', () => {
  it('stays pending for a relative URL', async () => {
    expect(await settleState(globalThis.fetch('/api/unstubbed'))).toBe(PENDING)
  })

  it('returns to the pending default after unstubAllGlobals', async () => {
    vi.stubGlobal('fetch', () => {
      return Promise.resolve(new Response('ok'))
    })

    vi.unstubAllGlobals()

    expect(await settleState(globalThis.fetch('/api/unstubbed'))).toBe(PENDING)
  })
})
