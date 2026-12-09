import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'

import { storedRecord } from './helpers/stored-record'

vi.mock('server-only', () => {
  return {}
})

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-delete-complete-'))

process.env.STORAGE_ROOT = root

const { saveGeneration, deleteGenerationFiles } = await import('@/server/repos/generations')
const { listTools, saveTool } = await import('@/server/repos/tools')
const { STORAGE_TMP_DIR, THUMBS_DIR, toolRecordPath } = await import('@/server/paths')
const { deleteToolsForRecord } = await import('@/server/jobs/tool-delete')
const { runScratchDirPath, runTempDirPath } = await import('@/server/jobs/tool-run-outputs')
const { removeThumbsForRefs } = await import('@/server/media/thumb-cleanup')
const { thumbRefTag } = await import('@/server/media/thumb-ref')
const { isUploadReferenced } = await import('@/server/services/upload-cleanup')

async function exists(file: string): Promise<boolean> {
  try {
    await fs.stat(file)

    return true
  } catch {
    return false
  }
}

function makeTool(params: { id: string; recordId: string; savedAs?: string }): ToolRecord {
  const { id, recordId, savedAs } = params
  const now = new Date().toISOString()

  return {
    id,
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'video', recordId },
    inputs: { scale: 2 },
    status: 'completed',
    savedAs,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
    outputs: [],
  }
}

beforeAll(async () => {
  await fs.mkdir(path.join(root, 'videos'), { recursive: true })
  await fs.mkdir(STORAGE_TMP_DIR, { recursive: true })
  await fs.mkdir(THUMBS_DIR, { recursive: true })
})

beforeEach(async () => {
  await fs.rm(path.join(root, 'videos'), { recursive: true, force: true })
  await fs.rm(STORAGE_TMP_DIR, { recursive: true, force: true })
  await fs.rm(path.join(root, 'tools'), { recursive: true, force: true })
  await fs.mkdir(path.join(root, 'videos'), { recursive: true })
  await fs.mkdir(STORAGE_TMP_DIR, { recursive: true })
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('tool records follow the deleted record', () => {
  it('drops tool runs sourced from the record and their temp dirs', async () => {
    const recordId = randomUUID()
    const tool = makeTool({ id: randomUUID(), recordId })

    await saveTool(tool)

    const scratch = runScratchDirPath(tool.id)
    const shared = runTempDirPath(recordId)

    await fs.mkdir(scratch, { recursive: true })
    await fs.mkdir(shared, { recursive: true })

    await deleteToolsForRecord(recordId)

    expect(await exists(toolRecordPath(tool.id))).toBe(false)
    expect(await exists(scratch)).toBe(false)
    expect(await exists(shared)).toBe(false)
    expect(await listTools()).toEqual([])
  })

  it('keeps tool runs that save a different record only when it is untouched', async () => {
    const recordId = randomUUID()
    const outputId = randomUUID()
    const kept = makeTool({ id: randomUUID(), recordId: randomUUID(), savedAs: outputId })
    const owned = makeTool({ id: randomUUID(), recordId, savedAs: outputId })

    await saveTool(kept)
    await saveTool(owned)

    await deleteToolsForRecord(recordId)

    const remaining = await listTools()

    expect(
      remaining.map((record) => {
        return record.id
      }),
    ).toEqual([kept.id])
  })
})

describe('thumbs follow the ref', () => {
  it('removes only the cache files tagged with the deleted ref', async () => {
    const ref = 'videos/record.mp4'
    const other = 'videos/other.mp4'
    const doomed = path.join(THUMBS_DIR, `${'a'.repeat(40)}.${thumbRefTag(ref)}.webp`)
    const survivor = path.join(THUMBS_DIR, `${'b'.repeat(40)}.${thumbRefTag(other)}.webp`)

    await fs.writeFile(doomed, 'webp')
    await fs.writeFile(survivor, 'webp')

    await removeThumbsForRefs([ref])

    expect(await exists(doomed)).toBe(false)
    expect(await exists(survivor)).toBe(true)
  })
})

describe('uploads follow the last reference', () => {
  it('stops referencing an upload once the only record is deleted', async () => {
    const uploadId = randomUUID()

    const record = storedRecord(randomUUID(), {
      input: {
        ...storedRecord(randomUUID()).input,
        references: [uploadId],
      },
    })

    await saveGeneration(record)

    expect(await isUploadReferenced(uploadId)).toBe(true)

    await deleteGenerationFiles(record.id)

    expect(await isUploadReferenced(uploadId)).toBe(false)
  })
})
