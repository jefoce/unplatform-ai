import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const ROOT = path.join(os.tmpdir(), `cf-media-missing-${String(process.pid)}-${String(Date.now())}`)
const PRESENT = path.join(ROOT, 'present')
const GONE = path.join(ROOT, 'gone')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

type ResolveMediaRef = (segments: string[]) => Promise<{ absolutePath: string }>

let resolveMediaRef: ResolveMediaRef
const presentId = randomUUID()
const goneId = randomUUID()

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'data'), { recursive: true })
  await fs.mkdir(PRESENT, { recursive: true })
  await fs.writeFile(path.join(PRESENT, 'inside.mp4'), 'inside')
  await fs.mkdir(GONE, { recursive: true })
  await fs.rmdir(GONE)

  await fs.writeFile(
    path.join(ROOT, 'data', 'folders.json'),
    JSON.stringify([
      { id: presentId, name: 'present', path: PRESENT, addedAt: new Date().toISOString() },
      { id: goneId, name: 'gone', path: GONE, addedAt: new Date().toISOString() },
    ]),
  )

  const mediaRef = await import('@/server/fs/media-ref')

  resolveMediaRef = mediaRef.resolveMediaRef
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

describe('folder media refs', () => {
  it('still resolves a present file', async () => {
    const media = await resolveMediaRef(['folders', presentId, 'inside.mp4'])

    expect(media.absolutePath).toBe(await fs.realpath(path.join(PRESENT, 'inside.mp4')))
  })

  it('404s a missing file in a present folder', async () => {
    await expect(resolveMediaRef(['folders', presentId, 'missing.mp4'])).rejects.toMatchObject({
      status: 404,
    })
  })

  it('404s every file when the folder root is gone', async () => {
    await expect(resolveMediaRef(['folders', goneId, 'inside.mp4'])).rejects.toMatchObject({
      status: 404,
    })
  })
})
