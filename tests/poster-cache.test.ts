import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => {
  return { calls: 0 }
})

vi.mock('@/server/media/poster-frame', () => {
  return {
    extractPosterFrame: async (params: { outPath: string }) => {
      state.calls += 1
      await fs.mkdir(path.dirname(params.outPath), { recursive: true })
      await fs.writeFile(params.outPath, 'frame')
    },
  }
})

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-poster-cache-'))

vi.stubEnv('STORAGE_ROOT', root)

const { posterFrameFor } = await import('@/server/media/poster-cache')

const input = { absolutePath: path.join(root, 'video.mp4'), ref: 'downloads/video.mp4', mtimeMs: 1 }

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

describe('posterFrameFor', () => {
  it('extracts one frame per ref and mtime, sharing it across widths', async () => {
    state.calls = 0

    const [first, second] = await Promise.all([posterFrameFor(input), posterFrameFor(input)])
    const third = await posterFrameFor(input)

    expect(first).toBe(second)
    expect(third).toBe(first)
    expect(state.calls).toBe(1)
    await expect(fs.stat(first)).resolves.toBeTruthy()
  })

  it('extracts a new frame when the mtime changes', async () => {
    state.calls = 0

    const next = await posterFrameFor({ ...input, mtimeMs: 2 })

    expect(state.calls).toBe(1)
    await expect(fs.stat(next)).resolves.toBeTruthy()
  })
})
