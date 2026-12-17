import { randomUUID } from 'node:crypto'
import fs, { access, mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { UPLOAD_CLEANUP_MS } from '@/core/constants'
import { BUILTIN_MODELS } from '@/core/models/builtin-models'

function modelById(id: string) {
  const model = BUILTIN_MODELS.find((entry) => {
    return entry.id === id
  })

  if (!model) {
    throw new Error(`Missing built-in model ${id}`)
  }

  return model
}

const root = await mkdtemp(path.join(os.tmpdir(), 'cf-temp-sweep-'))

process.env.STORAGE_ROOT = root
delete process.env.APP_TOKEN

const { MASKS_DIR, SWEEP_DIRS, sweepInterruptedTemps } = await import('@/server/fs/temp-sweep')
const { sweepModels } = await import('@/server/models/sweep')
const { saveEditStack } = await import('@/server/repos/edit-stacks')

const {
  COMPAT_DIR,
  DATA_DIR,
  VIDEOS_DIR,
  EDITS_DIR,
  IMAGES_DIR,
  STORAGE_TMP_DIR,
  THUMBS_DIR,
  TOOLS_DIR,
} = await import('@/server/paths')

const editStackDir = path.join(EDITS_DIR, randomUUID())

const ownedDirs = [...SWEEP_DIRS, EDITS_DIR, editStackDir]

const hash = (char: string): string => {
  return char.repeat(40)
}

const strayTemps = [
  path.join(DATA_DIR, `endpoints.json.tmp-${randomUUID()}`),
  path.join(IMAGES_DIR, `${randomUUID()}-0.png.tmp-${randomUUID()}`),
  path.join(THUMBS_DIR, `x.webp.tmp-${randomUUID()}`),
  path.join(THUMBS_DIR, `${hash('a')}.tmp-${randomUUID()}.png`),
  path.join(COMPAT_DIR, `${hash('b')}.tmp-${randomUUID()}.mp4`),
  path.join(VIDEOS_DIR, `${randomUUID()}.frame.tmp-${randomUUID()}.png`),
  path.join(DATA_DIR, `endpoint-models.json.tmp-${randomUUID()}`),
  path.join(TOOLS_DIR, `tool-out.tmp-${randomUUID()}.png`),
  path.join(MASKS_DIR, `${randomUUID()}.png.tmp-${randomUUID()}`),
  path.join(EDITS_DIR, `stack.tmp-${randomUUID()}`),
  path.join(editStackDir, `${randomUUID()}-mask-0.png.tmp-${randomUUID()}`),
]

const legacyTemps = [
  path.join(THUMBS_DIR, `${hash('c')}.${randomUUID()}.tmp.png`),
  path.join(COMPAT_DIR, `${hash('d')}.${randomUUID()}.tmp.m4a`),
  path.join(VIDEOS_DIR, `${randomUUID()}.frame-${randomUUID()}.tmp.png`),
]

const keepFile = path.join(DATA_DIR, 'keep.json')
const recordFile = path.join(VIDEOS_DIR, `${randomUUID()}.json`)
const partFile = path.join(VIDEOS_DIR, `${randomUUID()}.mp4.part`)

async function exists(file: string): Promise<boolean> {
  return access(file).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

beforeAll(async () => {
  await Promise.all(
    ownedDirs.map((dir) => {
      return mkdir(dir, { recursive: true })
    }),
  )

  await Promise.all(
    [...strayTemps, ...legacyTemps, keepFile, recordFile, partFile].map((file) => {
      return writeFile(file, 'bytes')
    }),
  )
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('sweepInterruptedTemps', () => {
  it('removes interrupted temp files and keeps records and parts', async () => {
    const removed = await sweepInterruptedTemps()

    expect(removed).toBe(strayTemps.length + legacyTemps.length)

    for (const file of [...strayTemps, ...legacyTemps]) {
      expect(await exists(file)).toBe(false)
    }

    expect(await exists(keepFile)).toBe(true)
    expect(await exists(recordFile)).toBe(true)
    expect(await exists(partFile)).toBe(true)
  })

  it('reaps stale temp subdirectories and keeps fresh ones', async () => {
    const staleDir = path.join(STORAGE_TMP_DIR, `run-${randomUUID()}`)
    const freshDir = path.join(STORAGE_TMP_DIR, `run-${randomUUID()}`)
    const old = new Date(Date.now() - UPLOAD_CLEANUP_MS - 60_000)

    await mkdir(staleDir, { recursive: true })
    await mkdir(freshDir, { recursive: true })
    await writeFile(path.join(staleDir, 'frame-000000.png'), 'bytes')
    await writeFile(path.join(freshDir, 'frame-000000.png'), 'bytes')
    await utimes(staleDir, old, old)

    await sweepInterruptedTemps()

    expect(await exists(staleDir)).toBe(false)
    expect(await exists(freshDir)).toBe(true)
  })

  it('keeps sweeping after an unlink fails', async () => {
    const failing = path.join(DATA_DIR, `fail.tmp-${randomUUID()}`)
    const later = path.join(DATA_DIR, `later.tmp-${randomUUID()}`)

    await writeFile(failing, 'bytes')
    await writeFile(later, 'bytes')

    const realUnlink = fs.unlink.bind(fs)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    vi.spyOn(fs, 'unlink').mockImplementation(async (file) => {
      if (file === failing) {
        const error: NodeJS.ErrnoException = new Error('EACCES: permission denied')

        error.code = 'EACCES'

        throw error
      }

      await realUnlink(file)
    })

    await expect(sweepInterruptedTemps()).resolves.toBe(1)
    expect(await exists(failing)).toBe(true)
    expect(await exists(later)).toBe(false)
    expect(warn).toHaveBeenCalled()

    vi.restoreAllMocks()
  })

  it('sweeps model parts, temp dirs and adopted backups', async () => {
    await sweepModels()

    const models = path.join(root, 'models')
    const adoptedId = 'model-adopted'
    const orphanId = 'model-orphan'
    const tempDir = path.join(models, `.${adoptedId}.tmp-${randomUUID()}`)
    const oldDir = path.join(models, `.${adoptedId}.old-${randomUUID()}`)
    const orphanBackup = path.join(models, `.${orphanId}.old-${randomUUID()}`)
    const partFile = path.join(models, `${adoptedId}.tar.zst.part`)

    await mkdir(tempDir, { recursive: true })
    await mkdir(oldDir, { recursive: true })
    await mkdir(orphanBackup, { recursive: true })
    await mkdir(path.join(models, adoptedId), { recursive: true })
    await writeFile(partFile, 'bytes')

    const removed = await sweepModels()

    expect(removed).toBe(3)
    expect(await exists(tempDir)).toBe(false)
    expect(await exists(oldDir)).toBe(false)
    expect(await exists(partFile)).toBe(false)
    expect(await exists(orphanBackup)).toBe(true)
  })
})

describe('sweepInterruptedTemps edit files', () => {
  it('removes owned edit files no stack references', async () => {
    const recordId = randomUUID()
    const dir = path.join(EDITS_DIR, recordId)
    const keptId = randomUUID()
    const kept = path.join(dir, `${keptId}.png`)
    const orphan = path.join(dir, `${randomUUID()}.png`)

    await mkdir(dir, { recursive: true })
    await writeFile(kept, 'bytes')
    await writeFile(orphan, 'bytes')

    await saveEditStack({
      recordId,
      coverId: keptId,
      versions: [
        {
          id: keptId,
          parentId: null,
          toolId: randomUUID(),
          file: `edits/${recordId}/${keptId}.png`,
          width: 1,
          height: 1,
          hasAlpha: false,
          label: 'Upscale 2x',
          createdAt: new Date().toISOString(),
          status: 'completed',
        },
      ],
    })

    const removed = await sweepInterruptedTemps()

    expect(removed).toBeGreaterThanOrEqual(1)
    expect(await exists(orphan)).toBe(false)
    expect(await exists(kept)).toBe(true)
  })
})

describe('sweepModels parts', () => {
  const models = path.join(root, 'models')
  const resumable = modelById('yunet')
  const oversize = modelById('realesr-x4v3')

  it('keeps a resumable part and removes parts that cannot resume', async () => {
    const resumablePart = path.join(models, `${resumable.id}.tar.zst.part`)
    const oversizePart = path.join(models, `${oversize.id}.tar.zst.part`)
    const unknownPart = path.join(models, 'model-unknown.tar.zst.part')

    await mkdir(models, { recursive: true })
    await writeFile(resumablePart, 'bytes')
    await writeFile(oversizePart, Buffer.alloc(oversize.archiveBytes + 1))
    await writeFile(unknownPart, 'bytes')

    const removed = await sweepModels()

    expect(removed).toBe(2)
    expect(await exists(resumablePart)).toBe(true)
    expect(await exists(oversizePart)).toBe(false)
    expect(await exists(unknownPart)).toBe(false)
  })
})
