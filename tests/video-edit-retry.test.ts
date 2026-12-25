import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as JsonFileModule from '@/server/fs/json-file'
import type * as GenerationsModule from '@/server/repos/generations'

import type { GenerationRecord } from '../src/core/schemas/generation-record'
import { storedRecord } from './helpers/stored-record'

const ROOT = path.join(os.tmpdir(), `cf-video-edit-retry-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

const faults = vi.hoisted(() => {
  return { update: 0, readOf: '', readAt: 0 }
})

/** True for the read a test wants to fail, counted per file. */
function isFailingRead(file: string): boolean {
  if (faults.readOf === '' || !file.includes(faults.readOf)) {
    return false
  }

  faults.readAt -= 1

  return faults.readAt === 0
}

vi.mock('@/server/fs/json-file', async (original) => {
  const actual = await original<typeof JsonFileModule>()

  return {
    ...actual,
    readJson: async (...args: Parameters<typeof JsonFileModule.readJson>) => {
      if (isFailingRead(args[0])) {
        return null
      }

      return actual.readJson(...args)
    },
    readJsonStrict: async (...args: Parameters<typeof JsonFileModule.readJsonStrict>) => {
      if (isFailingRead(args[0])) {
        throw new Error('EIO')
      }

      return actual.readJsonStrict(...args)
    },
  }
})

const createGeneration = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/repos/generations', async (original) => {
  const actual = await original<typeof GenerationsModule>()

  return {
    ...actual,
    updateGenerationStrict: async (
      ...args: Parameters<typeof GenerationsModule.updateGenerationStrict>
    ): Promise<GenerationRecord | null> => {
      if (faults.update > 0) {
        faults.update -= 1

        throw new Error('Record write failed')
      }

      return actual.updateGenerationStrict(...args)
    },
  }
})

vi.mock('@/server/services/create-generation', () => {
  return { createGeneration }
})

const { deleteGenerationFiles, getGeneration, saveGeneration } =
  await import('@/server/repos/generations')

const { retryEdit } = await import('@/server/services/edit-retry')
const { INTERRUPT_SENDING_TEXT } = await import('@/core/provider-errors/app')

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'videos'), { recursive: true })
})

beforeEach(() => {
  faults.update = 0
  faults.readOf = ''
  faults.readAt = 0
  createGeneration.mockReset()

  createGeneration.mockImplementation(() => {
    return saveGeneration(storedRecord(randomUUID(), { status: 'submitting' }))
  })
})

async function failedRun(overrides: Partial<GenerationRecord>): Promise<GenerationRecord> {
  const source = await saveGeneration(storedRecord(randomUUID()))

  return saveGeneration(
    storedRecord(randomUUID(), {
      status: 'failed',
      error: 'The model refused',
      attachedTo: { recordId: source.id, versionId: source.id },
      ...overrides,
    }),
  )
}

describe('retry of a failed edit', () => {
  it('pays once for two clicks or two windows', async () => {
    const run = await failedRun({})
    const results = await Promise.allSettled([retryEdit(run.id, 0.15), retryEdit(run.id, 0.15)])

    expect(createGeneration).toHaveBeenCalledOnce()

    expect(
      results.map((result) => {
        return result.status
      }),
    ).toEqual(['fulfilled', 'rejected'])

    expect(await getGeneration(run.id)).toBeNull()
  })

  it('pays nothing for a run that recovered', async () => {
    const run = await failedRun({ status: 'in_progress', error: undefined })

    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('no longer failed')
    expect(createGeneration).not.toHaveBeenCalled()
  })

  it('pays nothing for a result that only failed to download', async () => {
    const run = await failedRun({ error: 'Download failed: 500', downloadFailed: true })

    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('paid already')
    expect(createGeneration).not.toHaveBeenCalled()
  })

  it('keeps the record of a run that may have been charged', async () => {
    const run = await failedRun({ error: INTERRUPT_SENDING_TEXT })

    await retryEdit(run.id, 0.15)

    expect(await getGeneration(run.id)).toMatchObject({ status: 'cancelled' })
    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('no longer failed')
    expect(createGeneration).toHaveBeenCalledOnce()
  })
})

describe('retry when something goes wrong', () => {
  it.each(['The model refused', INTERRUPT_SENDING_TEXT])(
    'pays nothing when the failed run cannot be closed first: %s',
    async (error) => {
      const run = await failedRun({ error })

      faults.update = 1

      await expect(retryEdit(run.id, 0.15)).rejects.toThrow('Record write failed')
      expect(createGeneration).not.toHaveBeenCalled()

      await retryEdit(run.id, 0.15)
      await expect(retryEdit(run.id, 0.15)).rejects.toThrow()
      expect(createGeneration).toHaveBeenCalledOnce()
    },
  )

  it('counts a run that was saved before its start failed', async () => {
    const run = await failedRun({})

    createGeneration.mockImplementationOnce(async (_input: unknown, options: { id: string }) => {
      await saveGeneration(storedRecord(options.id, { status: 'submitting' }))

      throw new Error('Queue stopped')
    })

    expect(await retryEdit(run.id, 0.15)).toMatchObject({ status: 'submitting' })
    await expect(retryEdit(run.id, 0.15)).rejects.toThrow()
    expect(createGeneration).toHaveBeenCalledOnce()
  })

  it.each([1, 2])('starts at most one run when read %i of the failed run fails', async (readAt) => {
    const run = await failedRun({ error: INTERRUPT_SENDING_TEXT })

    faults.readOf = run.id
    faults.readAt = readAt

    await retryEdit(run.id, 0.15).catch(() => {})
    faults.readOf = ''
    await retryEdit(run.id, 0.15).catch(() => {})

    expect(createGeneration).toHaveBeenCalledOnce()
  })

  it('stays closed when nobody can tell whether the new run was saved', async () => {
    const run = await failedRun({})

    createGeneration.mockImplementationOnce(async (_input: unknown, options: { id: string }) => {
      await saveGeneration(storedRecord(options.id, { status: 'submitting' }))
      faults.readOf = options.id
      faults.readAt = 1

      throw new Error('Queue stopped')
    })

    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('may have started')
    faults.readOf = ''
    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('no longer failed')
    expect(createGeneration).toHaveBeenCalledOnce()
  })

  it('never runs again after the new run was dismissed', async () => {
    const run = await failedRun({ error: INTERRUPT_SENDING_TEXT })
    const created = await retryEdit(run.id, 0.15)

    await deleteGenerationFiles(created.id)
    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('no longer failed')
    expect(createGeneration).toHaveBeenCalledOnce()
  })

  it('stays closed when neither the new run nor the reopening works', async () => {
    const run = await failedRun({})

    createGeneration.mockImplementationOnce(() => {
      faults.update = 1

      throw new Error('Price unavailable')
    })

    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('Price unavailable')
    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('no longer failed')
    expect(createGeneration).toHaveBeenCalledOnce()
  })

  it('passes on the price the user agreed to', async () => {
    const run = await failedRun({})

    await retryEdit(run.id, 0.15)

    expect(createGeneration).toHaveBeenCalledWith(
      run.input,
      expect.objectContaining({ expectedUsd: 0.15 }),
    )
  })

  it('keeps the failed run when the new one is refused', async () => {
    const run = await failedRun({})

    createGeneration.mockRejectedValueOnce(new Error('Price unavailable'))

    await expect(retryEdit(run.id, 0.15)).rejects.toThrow('Price unavailable')
    expect(await getGeneration(run.id)).toMatchObject({ status: 'failed' })
  })
})
