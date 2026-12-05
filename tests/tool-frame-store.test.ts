import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it, vi } from 'vitest'

import { VIDEO_FRAME_WINDOW } from '../src/core/constants'
import { removeTempDir } from '../src/server/fs/temp-dir'
import { createFrameStore, type StoredFrame } from '../src/server/tools/video/frame-store'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-frame-store-'))

afterAll(async () => {
  await removeTempDir(root)
})

describe('tool frame store', () => {
  it('keeps frames in memory under the budget', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      // The test asserts the call count.
    })

    const dir = path.join(root, 'memory')
    const store = createFrameStore({ dir, budgetBytes: 1024 })
    const frame = Buffer.alloc(16, 7)
    const ref = await store.put(frame)

    expect(ref.file).toBeNull()
    expect(await store.take(ref)).toEqual(frame)

    await store.drop(ref)

    expect(warn).not.toHaveBeenCalled()
    await expect(fs.access(dir)).rejects.toThrow()

    warn.mockRestore()
  })

  it('never fills more frames than the window', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      // The test asserts the call count.
    })

    const dir = path.join(root, 'window')
    const store = createFrameStore({ dir, budgetBytes: 1024 ** 3 })
    const refs: StoredFrame[] = []

    for (let index = 0; index < VIDEO_FRAME_WINDOW + 2; index += 1) {
      refs.push(await store.put(Buffer.alloc(16, index)))
    }

    const inMemory = refs.filter((ref) => {
      return ref.buffer !== null
    })

    expect(inMemory).toHaveLength(VIDEO_FRAME_WINDOW)
    expect(refs).toHaveLength(VIDEO_FRAME_WINDOW + 2)

    for (const ref of refs) {
      await store.drop(ref)
    }

    warn.mockRestore()
  })

  it('spills past the budget and logs once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      // The test asserts the call count.
    })

    const dir = path.join(root, 'spill')
    const store = createFrameStore({ dir, budgetBytes: 8 })
    const first = await store.put(Buffer.alloc(6, 1))
    const second = await store.put(Buffer.alloc(6, 2))
    const spilled = second.file

    expect(first.file).toBeNull()
    expect(spilled).not.toBeNull()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(await store.take(second)).toEqual(Buffer.alloc(6, 2))

    await store.drop(first)
    await store.drop(second)

    if (spilled !== null) {
      await expect(fs.access(spilled)).rejects.toThrow()
    }

    warn.mockRestore()
  })
})
