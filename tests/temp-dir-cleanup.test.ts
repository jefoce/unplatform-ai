import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { removeTempDir } from '../src/server/fs/temp-dir'

const ROOT = path.join(os.tmpdir(), `temp-dir-${process.pid}-${Date.now()}`)

async function exists(target: string): Promise<boolean> {
  return fs.stat(target).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

async function makeTree(): Promise<void> {
  await fs.mkdir(path.join(ROOT, 'nested'), { recursive: true })
  await fs.writeFile(path.join(ROOT, 'clip.mp4'), 'clip')
  await fs.writeFile(path.join(ROOT, 'nested', 'frame.png'), 'frame')
}

afterEach(async () => {
  vi.restoreAllMocks()
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('removeTempDir', () => {
  it('removes a nested tree', async () => {
    await makeTree()

    await removeTempDir(ROOT)

    expect(await exists(ROOT)).toBe(false)
  })

  it('retries a busy removal and succeeds', async () => {
    await makeTree()

    // Windows reports EBUSY while a file handle is open. The cleanup must retry.
    const locked = Object.assign(new Error('EBUSY: resource busy or locked, rm'), {
      code: 'EBUSY',
    })

    const realRm = fs.rm.bind(fs)

    let attempts = 0

    const remove = vi.spyOn(fs, 'rm').mockImplementation(async (target, options) => {
      attempts += 1

      if (attempts === 1) {
        throw locked
      }

      await realRm(target, options)
    })

    await removeTempDir(ROOT)

    expect(await exists(ROOT)).toBe(false)
    expect(remove).toHaveBeenCalledTimes(2)
  })

  it('does not throw when every removal attempt stays busy', async () => {
    await makeTree()

    const locked = Object.assign(new Error('EBUSY: resource busy or locked, rm'), {
      code: 'EBUSY',
    })

    const remove = vi.spyOn(fs, 'rm').mockImplementation(() => {
      return Promise.reject(locked)
    })

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(removeTempDir(ROOT)).resolves.toBeUndefined()

    expect(remove).toHaveBeenCalledTimes(6)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('succeeds while a file stays open for a moment', async () => {
    await makeTree()

    const handle = await fs.open(path.join(ROOT, 'clip.mp4'), 'r')

    const closing = delay(120).then(() => {
      return handle.close()
    })

    await removeTempDir(ROOT)
    await closing

    expect(await exists(ROOT)).toBe(false)
  })
})
