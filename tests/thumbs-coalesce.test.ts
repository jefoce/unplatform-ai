import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, describe, expect, it, vi } from 'vitest'

const FIXTURE_PNG = fileURLToPath(new URL('./fixtures/media/sample.png', import.meta.url))

const state = vi.hoisted(() => {
  return {
    sourcePath: '',
    calls: 0,
    release: null as null | (() => void),
  }
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

vi.mock('@/server/fs/media-ref', () => {
  return {
    resolveMediaRef: async (ref: string[]) => {
      return { absolutePath: state.sourcePath, kind: 'image' as const, ref: ref.join('/') }
    },
  }
})

vi.mock('@/server/media/webp-cap', () => {
  return {
    encodeWebpUnderCap: async () => {
      state.calls += 1

      await new Promise<void>((resolve) => {
        state.release = resolve
      })

      return { buffer: Buffer.from('webp'), contentType: 'image/webp' }
    },
  }
})

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-thumbs-coalesce-'))

vi.stubEnv('STORAGE_ROOT', root)

state.sourcePath = path.join(root, 'source.png')
await fs.copyFile(FIXTURE_PNG, state.sourcePath)

const { GET } = await import('@/app/api/thumbs/[...ref]/route')

const context = {
  params: Promise.resolve({ ref: ['images', 'source.png'] }),
}

function thumbRequest(width: number): Request {
  return new Request(`http://127.0.0.1:3000/api/thumbs/images/source.png?w=${String(width)}`, {
    headers: { host: '127.0.0.1:3000' },
  })
}

afterAll(async () => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

describe('GET /api/thumbs/[...ref] waits for the in-flight render', () => {
  it('coalesces two requests into one render and answers both', async () => {
    state.calls = 0

    const first = GET(thumbRequest(320), context)
    const second = GET(thumbRequest(320), context)

    await vi.waitFor(() => {
      expect(state.calls).toBe(1)
    })

    state.release?.()

    const [firstResponse, secondResponse] = await Promise.all([first, second])

    expect(firstResponse.status).toBe(200)
    expect(secondResponse.status).toBe(200)
    expect(state.calls).toBe(1)
  })

  it('waits for a cold 1920px render past 10 s instead of answering 503', async () => {
    vi.useFakeTimers()
    state.calls = 0

    try {
      const outcome = GET(thumbRequest(1920), context).then(
        (response) => {
          return response.status
        },
        (error: unknown) => {
          return error
        },
      )

      for (let step = 0; step < 100 && state.calls === 0; step += 1) {
        await vi.advanceTimersByTimeAsync(0)
      }

      expect(state.calls).toBe(1)

      await vi.advanceTimersByTimeAsync(12_000)
      state.release?.()

      expect(await outcome).toBe(200)
    } finally {
      vi.useRealTimers()
    }
  })
})
