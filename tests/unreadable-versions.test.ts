import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '../src/core/schemas/edit-stack'
import type { ImageRecord } from '../src/core/schemas/image-record'
import { imageRecord } from './helpers/image-record'
import { storedRecord } from './helpers/stored-record'

const ROOT = path.join(os.tmpdir(), `cf-unreadable-versions-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

const fault = vi.hoisted(() => {
  return { file: '', from: 0, count: 0 }
})

/** Fails reads of one file like a disk error, starting at a given read. */
function isFailingRead(file: unknown): boolean {
  if (fault.file === '' || !String(file).endsWith(fault.file)) {
    return false
  }

  fault.from -= 1

  if (fault.from > 0 || fault.count <= 0) {
    return false
  }

  fault.count -= 1

  return true
}

function diskError(): Error {
  return Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })
}

vi.mock('node:fs/promises', async (original) => {
  const actual = await original<{ default: typeof fs }>()

  const patched = {
    ...actual.default,
    readFile: (async (...args: Parameters<typeof fs.readFile>) => {
      if (isFailingRead(args[0])) {
        throw diskError()
      }

      return actual.default.readFile(...args)
    }) as typeof fs.readFile,
    access: (async (...args: Parameters<typeof fs.access>) => {
      if (isFailingRead(args[0])) {
        throw diskError()
      }

      return actual.default.access(...args)
    }) as typeof fs.access,
  }

  return { ...actual, ...patched, default: patched }
})

const { appendEditVersion } = await import('@/server/edits/append-version')

const { repairEditSummaries, syncRecordEditSummary } = await import('@/server/edits/record-summary')

const { sweepInterruptedTemps } = await import('@/server/fs/temp-sweep')
const { readEditStack, saveEditStack } = await import('@/server/repos/edit-stacks')
const { getGeneration, saveGeneration } = await import('@/server/repos/generations')
const { saveImage } = await import('@/server/repos/images')
const { attachMasksToVersion } = await import('@/server/tools/mask/attach')
const { resolveSource } = await import('@/server/tools/source')

beforeAll(async () => {
  for (const name of ['videos', 'images', 'edits', 'grades', 'tmp']) {
    await fs.mkdir(path.join(ROOT, name), { recursive: true })
  }
})

interface FailParams {
  file: string
  from?: number
  count?: number
}

async function failing<T>(params: FailParams, run: () => Promise<T>): Promise<T> {
  fault.file = params.file
  fault.from = params.from ?? 1
  fault.count = params.count ?? 1000

  try {
    return await run()
  } finally {
    fault.file = ''
  }
}

function version(recordId: string, overrides: Partial<EditVersion>): EditVersion {
  const id = randomUUID()

  return {
    id,
    parentId: null,
    toolId: 'original',
    file: `edits/${recordId}/${id}.png`,
    width: 8,
    height: 8,
    hasAlpha: false,
    label: 'Original',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    ...overrides,
  }
}

function png(): Promise<Buffer> {
  return sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 1, g: 2, b: 3 } },
  })
    .png()
    .toBuffer()
}

interface SavedStack {
  recordId: string
  original: EditVersion
  graded: EditVersion
  stackFile: string
  text: string
}

/** Two versions with their files, as after one grade. */
async function savedStack(recordId: string): Promise<SavedStack> {
  const original = version(recordId, {})

  const graded = version(recordId, {
    parentId: original.id,
    toolId: randomUUID(),
    label: 'Grade',
  })

  await fs.mkdir(path.join(ROOT, 'edits', recordId), { recursive: true })

  for (const entry of [original, graded]) {
    await fs.writeFile(path.join(ROOT, entry.file), await png())
  }

  await saveEditStack({ recordId, coverId: graded.id, versions: [original, graded] })
  await syncRecordEditSummary(recordId)

  const stackFile = path.join(ROOT, 'edits', recordId, 'stack.json')

  return { recordId, original, graded, stackFile, text: await fs.readFile(stackFile, 'utf8') }
}

async function gradedVideo(): Promise<SavedStack> {
  const { id } = await saveGeneration(storedRecord(randomUUID()))

  return savedStack(id)
}

async function gradedImage(): Promise<SavedStack> {
  const record: ImageRecord = { ...imageRecord(), id: randomUUID() }

  await saveImage(record)

  return savedStack(record.id)
}

async function expectUntouched(saved: SavedStack): Promise<void> {
  expect(await fs.readFile(saved.stackFile, 'utf8')).toBe(saved.text)

  for (const entry of [saved.original, saved.graded]) {
    const stats = await fs.stat(path.join(ROOT, entry.file))

    expect(stats.size).toBeGreaterThan(0)
  }
}

describe('a version list that cannot be read', () => {
  it('is not replaced when a mask is attached', async () => {
    const saved = await gradedImage()
    const mask = await png()

    // The first read finds the picture. Every later one fails.
    await failing({ file: `${saved.recordId}/stack.json`, from: 2 }, async () => {
      await expect(
        attachMasksToVersion({
          recordId: saved.recordId,
          versionId: saved.graded.id,
          masks: [mask],
        }),
      ).rejects.toThrow()
    })

    await expectUntouched(saved)
  })

  it('keeps its files in the start-up clean-up', async () => {
    const saved = await gradedVideo()

    await failing({ file: `${saved.recordId}/stack.json` }, sweepInterruptedTemps)
    await expectUntouched(saved)
  })

  it('keeps the cover and count of its item', async () => {
    const saved = await gradedVideo()
    const before = (await getGeneration(saved.recordId))?.edits

    await failing({ file: `${saved.recordId}/stack.json` }, async () => {
      await expect(syncRecordEditSummary(saved.recordId)).rejects.toThrow('Unreadable json')
    })

    expect(before).toMatchObject({ count: 2, coverId: saved.graded.id })
    expect((await getGeneration(saved.recordId))?.edits).toEqual(before)
  })

  it('does not stop the repair of other items', async () => {
    const broken = await gradedVideo()
    const stale = await gradedVideo()
    const record = await getGeneration(stale.recordId)

    if (record === null) {
      throw new Error('No record')
    }

    await saveGeneration({ ...record, edits: { count: 9, coverId: 'gone' } })

    await failing({ file: `${broken.recordId}/stack.json` }, async () => {
      expect(await repairEditSummaries()).toBe(1)
    })

    expect((await getGeneration(stale.recordId))?.edits).toMatchObject({ count: 2 })
    expect((await getGeneration(broken.recordId))?.edits).toMatchObject({ count: 2 })
  })

  it('gives a tool an error, never another version of the picture', async () => {
    const saved = await gradedImage()

    await failing({ file: `${saved.recordId}/stack.json` }, async () => {
      await expect(
        resolveSource({
          recordKind: 'image',
          recordId: saved.recordId,
          outputId: saved.graded.id,
        }),
      ).rejects.toThrow('Unreadable json')
    })
  })
})

describe('an item that cannot be read', () => {
  it('keeps the files of its first version', async () => {
    const { id } = await saveGeneration(storedRecord(randomUUID()))
    const next = version(id, { label: 'Grade' })
    const file = path.join(ROOT, next.file)

    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, await png())

    await failing({ file: `${id}.json` }, async () => {
      await expect(
        appendEditVersion({ recordId: id, root: version(id, {}), version: next }),
      ).rejects.toThrow('Unreadable json')
    })

    expect((await fs.stat(file)).size).toBeGreaterThan(0)
    expect(await readEditStack(id)).toBeNull()
  })
})
