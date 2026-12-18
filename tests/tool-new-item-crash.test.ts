/* eslint-disable max-lines, max-lines-per-function, complexity -- crash and retry cases share one storage fixture */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as ToolNewItemModule from '@/server/jobs/tool-new-item'
import type * as ToolReconcileModule from '@/server/jobs/tool-reconcile'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as GenerationsModule from '@/server/repos/generations'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const control = vi.hoisted(() => {
  return {
    failRecordId: null as string | null,
  }
})

const downloadToolOutput = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/jobs/tool-output-download', () => {
  return { downloadToolOutput }
})

vi.mock('@/server/repos/edit-stacks', async (importOriginal) => {
  const actual = await importOriginal<typeof EditStacksModule>()

  return {
    ...actual,
    saveEditStack: async (stack: EditStack) => {
      if (stack.recordId === control.failRecordId) {
        throw new Error('crash before source cleanup')
      }

      return actual.saveEditStack(stack)
    },
  }
})

const ROOT = path.join(os.tmpdir(), `tool-new-item-crash-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let fixtures: typeof FixturesModule
let tools: typeof ToolsModule
let stacks: typeof EditStacksModule
let images: typeof ImagesModule
let generations: typeof GenerationsModule
let completeSaving: typeof ToolReconcileModule.completeSaving
let buildToolItem: typeof ToolNewItemModule.buildToolItem

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  fixtures = await import('./helpers/edit-version-fixtures')
  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
  images = await import('@/server/repos/images')
  generations = await import('@/server/repos/generations')
  completeSaving = (await import('@/server/jobs/tool-reconcile')).completeSaving
  buildToolItem = (await import('@/server/jobs/tool-new-item')).buildToolItem
})

beforeEach(() => {
  control.failRecordId = null
  downloadToolOutput.mockReset()
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file)

    return true
  } catch {
    return false
  }
}

interface SeededNewItem {
  tool: ToolRecord
  sourceRecordId: string
  sourceResult: EditVersion
  sourceFile: string
}

async function seedNewItemRun(): Promise<SeededNewItem> {
  const card = await fixtures.createCard({ root: ROOT, width: 60, height: 80 })
  const sourceRecordId = card.recordId
  const sourceImage = path.join(ROOT, 'images', `${sourceRecordId}-0.png`)
  const dir = path.join(ROOT, 'edits', sourceRecordId)
  const originalId = randomUUID()
  const resultId = randomUUID()
  const originalName = `${originalId}.png`
  const resultName = `${resultId}.png`

  await fs.mkdir(dir, { recursive: true })
  await fs.copyFile(sourceImage, path.join(dir, originalName))
  await fs.copyFile(sourceImage, path.join(dir, resultName))

  const now = new Date().toISOString()

  const original: EditVersion = {
    id: originalId,
    parentId: null,
    toolId: 'original',
    file: `edits/${sourceRecordId}/${originalName}`,
    width: 60,
    height: 80,
    hasAlpha: false,
    label: 'Original',
    createdAt: now,
    status: 'completed',
  }

  const toolId = randomUUID()

  const sourceResult: EditVersion = {
    id: resultId,
    parentId: original.id,
    toolId,
    file: `edits/${sourceRecordId}/${resultName}`,
    width: 120,
    height: 160,
    hasAlpha: false,
    label: 'Upscale 2x',
    createdAt: now,
    status: 'completed',
  }

  await stacks.saveEditStack({
    recordId: sourceRecordId,
    coverId: sourceResult.id,
    versions: [original, sourceResult],
  })

  const tool: ToolRecord = {
    id: toolId,
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: sourceRecordId, outputId: card.outputId },
    fromVersionId: original.id,
    inputs: { scale: 2 },
    destination: 'new-item',
    origin: { kind: 'tool', tool: 'upscale', options: {} },
    status: 'saving',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [
      {
        index: 0,
        kind: 'image',
        file: `edits/${sourceRecordId}/${resultName}`,
        role: 'primary',
        width: 120,
        height: 160,
      },
    ],
  }

  await tools.saveTool(tool)

  return {
    tool,
    sourceRecordId,
    sourceResult,
    sourceFile: path.join(ROOT, sourceResult.file),
  }
}

describe('new item source cleanup after save', () => {
  it('keeps source version and saves the new record before cleanup, then resumes cleanup idempotently', async () => {
    const { tool, sourceRecordId, sourceResult, sourceFile } = await seedNewItemRun()

    control.failRecordId = sourceRecordId

    await expect(completeSaving(tool.id)).rejects.toThrow('crash before source cleanup')

    const crashedTool = await tools.getTool(tool.id)

    expect(crashedTool?.status).toBe('saving')
    expect(crashedTool?.savedAs).toBe(tool.id)
    expect(await images.getImage(tool.id)).not.toBeNull()
    expect(await exists(sourceFile)).toBe(true)

    const sourceAfterCrash = await stacks.readEditStack(sourceRecordId)

    expect(
      sourceAfterCrash?.versions.some((version) => {
        return version.id === sourceResult.id
      }),
    ).toBe(true)

    expect(sourceAfterCrash?.coverId).toBe(sourceResult.id)

    const destinationAfterCrash = await stacks.readEditStack(tool.id)

    expect(destinationAfterCrash?.versions).toHaveLength(2)

    control.failRecordId = null

    await completeSaving(tool.id)

    const completed = await tools.getTool(tool.id)

    expect(completed?.status).toBe('completed')
    expect(completed?.savedAs).toBe(tool.id)

    const destination = await stacks.readEditStack(tool.id)

    expect(destination?.versions).toHaveLength(2)

    expect(
      destination?.versions.filter((version) => {
        return version.toolId === tool.id
      }),
    ).toHaveLength(1)

    const source = await stacks.readEditStack(sourceRecordId)

    expect(
      source?.versions.some((version) => {
        return version.id === sourceResult.id
      }),
    ).toBe(false)

    expect(source?.coverId).not.toBe(sourceResult.id)
    expect(await exists(sourceFile)).toBe(false)

    await completeSaving(tool.id)

    expect((await tools.getTool(tool.id))?.savedAs).toBe(tool.id)
    expect((await stacks.readEditStack(sourceRecordId))?.versions).toHaveLength(1)
    expect((await stacks.readEditStack(tool.id))?.versions).toHaveLength(2)
    expect((await images.getImage(tool.id))?.outputs).toHaveLength(1)
  })

  it('reuses a saved destination when savedAs was not persisted before the crash', async () => {
    const { tool, sourceRecordId, sourceResult } = await seedNewItemRun()

    const built = await buildToolItem(tool)

    expect(built?.recordId).toBe(tool.id)
    expect(await images.getImage(tool.id)).not.toBeNull()
    expect((await tools.getTool(tool.id))?.savedAs).toBeUndefined()

    const sourceBeforeRetry = await stacks.readEditStack(sourceRecordId)

    expect(
      sourceBeforeRetry?.versions.some((version) => {
        return version.id === sourceResult.id
      }),
    ).toBe(true)

    await completeSaving(tool.id)

    const completed = await tools.getTool(tool.id)

    expect(completed?.status).toBe('completed')
    expect(completed?.savedAs).toBe(tool.id)
    expect((await stacks.readEditStack(tool.id))?.versions).toHaveLength(2)

    expect(
      (await images.listImages()).filter((record) => {
        return record.id === tool.id
      }),
    ).toHaveLength(1)

    expect((await stacks.readEditStack(sourceRecordId))?.versions).toHaveLength(1)
  })

  it('reuses an appended version destination instead of appending a duplicate', async () => {
    const card = await fixtures.createCard({ root: ROOT, width: 60, height: 80 })
    const sourceRecordId = card.recordId
    const sourceImage = path.join(ROOT, 'images', `${sourceRecordId}-0.png`)
    const dir = path.join(ROOT, 'edits', sourceRecordId)
    const originalId = randomUUID()
    const runId = randomUUID()
    const originalName = `${originalId}.png`
    const runName = `${runId}.png`

    await fs.mkdir(dir, { recursive: true })
    await fs.copyFile(sourceImage, path.join(dir, originalName))
    await fs.copyFile(sourceImage, path.join(dir, runName))

    const now = new Date().toISOString()

    const original: EditVersion = {
      id: originalId,
      parentId: null,
      toolId: 'original',
      file: `edits/${sourceRecordId}/${originalName}`,
      width: 60,
      height: 80,
      hasAlpha: false,
      label: 'Original',
      createdAt: now,
      status: 'completed',
    }

    const toolId = randomUUID()

    const runVersion: EditVersion = {
      id: runId,
      parentId: original.id,
      toolId,
      file: `edits/${sourceRecordId}/${runName}`,
      width: 120,
      height: 160,
      hasAlpha: false,
      label: 'Upscale 2x',
      createdAt: now,
      status: 'completed',
    }

    await stacks.saveEditStack({
      recordId: sourceRecordId,
      coverId: runVersion.id,
      versions: [original, runVersion],
    })

    const tool: ToolRecord = {
      id: toolId,
      createdAt: now,
      updatedAt: now,
      role: 'upscale',
      engine: 'custom',
      source: { recordKind: 'image', recordId: sourceRecordId, outputId: card.outputId },
      fromVersionId: original.id,
      inputs: { scale: 2 },
      destination: 'version',
      binding: {
        provider: 'custom',
        endpointId: 'endpoint-one',
        modelId: 'custom-upscale',
        pricing: { mode: 'model', usd: 0 },
      },
      status: 'saving',
      cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
      outputs: [
        {
          index: 0,
          kind: 'image',
          file: 'https://example.com/out.png',
          role: 'primary',
        },
      ],
    }

    await tools.saveTool(tool)

    downloadToolOutput.mockResolvedValue({
      file: sourceImage,
      ext: '.png',
      width: 120,
      height: 160,
      hasAlpha: false,
    })

    await completeSaving(tool.id)

    expect(downloadToolOutput).not.toHaveBeenCalled()

    const completed = await tools.getTool(tool.id)
    const stack = await stacks.readEditStack(sourceRecordId)

    const versions = stack?.versions.filter((version) => {
      return version.toolId === tool.id
    })

    expect(completed?.status).toBe('completed')
    expect(versions).toHaveLength(1)
    expect(versions?.[0]?.id).toBe(runVersion.id)
    expect(completed?.outputs[0]?.file).toBe(runVersion.file)
    expect(stack?.coverId).toBe(runVersion.id)
    expect(generations.listGenerations).toBeDefined()
  })
})
