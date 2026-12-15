/* eslint-disable max-lines, max-lines-per-function -- destination and upload tests share one mocked storage fixture */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as ToolReconcileModule from '@/server/jobs/tool-reconcile'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as GenerationsModule from '@/server/repos/generations'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'
import type * as UploadsModule from '@/server/repos/uploads'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const { downloadToolOutput } = vi.hoisted(() => {
  return { downloadToolOutput: vi.fn() }
})

vi.mock('@/server/jobs/tool-output-download', () => {
  return { downloadToolOutput }
})

const ROOT = path.join(os.tmpdir(), `tool-new-item-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_UPSCALE_MOCK = process.env.UPSCALE_MOCK

process.env.STORAGE_ROOT = ROOT
process.env.UPSCALE_MOCK = '1'

let fixtures: typeof FixturesModule
let tools: typeof ToolsModule
let stacks: typeof EditStacksModule
let images: typeof ImagesModule
let generations: typeof GenerationsModule
let uploads: typeof UploadsModule
let runLocalTool: typeof RunLocalModule.runLocalTool
let completeSaving: typeof ToolReconcileModule.completeSaving

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  fixtures = await import('./helpers/edit-version-fixtures')
  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
  images = await import('@/server/repos/images')
  generations = await import('@/server/repos/generations')
  uploads = await import('@/server/repos/uploads')
  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  completeSaving = (await import('@/server/jobs/tool-reconcile')).completeSaving
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  process.env.UPSCALE_MOCK = PREVIOUS_UPSCALE_MOCK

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

async function expectSavedUpload(params: {
  recordId: string
  width: number
  height: number
}): Promise<void> {
  const { recordId, width, height } = params
  const saved = await tools.getTool(recordId)

  if (isNil(saved)) {
    throw new Error('Expected the saved tool record')
  }

  expect(saved.status).toBe('completed')

  if (isNil(saved.savedAs)) {
    throw new Error('Expected the upload run to save a new image')
  }

  const image = await images.getImage(saved.savedAs)

  if (isNil(image)) {
    throw new Error('Expected the saved image record')
  }

  expect(image.outputs[0]?.status).toBe('saved')

  const stack = await stacks.readEditStack(saved.savedAs)

  if (isNil(stack)) {
    throw new Error('Expected the saved edit stack')
  }

  expect(stack.versions).toHaveLength(2)
  expect(stack.versions[1]?.width).toBe(width)
  expect(stack.versions[1]?.height).toBe(height)
}

describe('a new-item tool run', () => {
  it('creates an image record with the source and the result as versions', async () => {
    const { card, upscaled } = await fixtures.createThreeVersionStack(ROOT)

    const base = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: upscaled.id,
      inputs: { scale: 2 },
    })

    const record = {
      ...base,
      destination: 'new-item' as const,
      origin: { kind: 'tool' as const, tool: 'upscale' as const, options: {} },
    }

    await tools.saveTool(record)
    await runLocalTool(record.id, new AbortController().signal)

    const saved = await tools.getTool(record.id)

    if (isNil(saved) || isNil(saved.savedAs)) {
      throw new Error('Expected a saved new item')
    }

    expect(saved.status).toBe('completed')

    const savedAs = saved.savedAs
    const image = await images.getImage(savedAs)

    if (isNil(image)) {
      throw new Error('Expected the new image')
    }

    expect(image.origin?.kind).toBe('tool')
    expect(image.cost.actualUsd).toBe(0)
    expect(image.derivedFrom).toBe(card.recordId)

    const stack = await stacks.readEditStack(savedAs)

    if (isNil(stack)) {
      throw new Error('Expected the new stack')
    }

    const [v1, v2] = stack.versions

    expect(stack.versions).toHaveLength(2)

    expect(
      stack.versions.map((version) => {
        return version.toolId
      }),
    ).toEqual(['original', record.id])

    expect(v2?.parentId).toBe(v1?.id)
    expect(stack.coverId).toBe(v2?.id)

    const sourceStack = await stacks.readEditStack(card.recordId)

    const toolVersions = sourceStack?.versions.filter((version) => {
      return version.toolId === record.id
    })

    expect(toolVersions).toEqual([])
  })
})

describe('tool run destinations', () => {
  it('downloads a remote url output into a new item', async () => {
    const { card } = await fixtures.createThreeVersionStack(ROOT)

    const base = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: null,
      inputs: { scale: 2 },
    })

    const record = {
      ...base,
      engine: 'custom' as const,
      destination: 'new-item' as const,
      origin: { kind: 'tool' as const, tool: 'upscale' as const, options: {} },
      outputs: [
        {
          index: 0,
          kind: 'image' as const,
          file: 'https://example.com/out.png',
          role: 'primary' as const,
        },
      ],
    }

    const tempDir = path.join(ROOT, 'tmp', record.id)
    const tempFile = path.join(tempDir, 'result.png')

    downloadToolOutput.mockImplementation(async () => {
      await fs.mkdir(tempDir, { recursive: true })

      await sharp({ create: { width: 60, height: 40, channels: 4, background: '#ff0000' } })
        .png()
        .toFile(tempFile)

      return { file: tempFile, ext: '.png', width: 60, height: 40, hasAlpha: true }
    })

    const { createToolItem } = await import('@/server/jobs/tool-new-item')
    const item = await createToolItem(record)

    if (isNil(item)) {
      throw new Error('Expected a new item from the remote output')
    }

    const image = await images.getImage(item.recordId)

    expect(image?.origin?.kind).toBe('tool')
    expect(image?.derivedFrom).toBe(card.recordId)

    const stack = await stacks.readEditStack(item.recordId)

    if (isNil(stack)) {
      throw new Error('Expected the new stack')
    }

    expect(stack.versions).toHaveLength(2)
    expect(stack.versions[1]?.parentId).toBe(stack.versions[0]?.id)

    expect(await exists(tempFile)).toBe(false)

    const second = await createToolItem(record)

    if (isNil(second)) {
      throw new Error('Expected the recheck to reuse the saved item')
    }

    expect(second.recordId).toBe(item.recordId)
    expect(second.recordId).toBe(record.id)
  })

  it('keeps the version destination on the source record', async () => {
    const { card, upscaled } = await fixtures.createThreeVersionStack(ROOT)

    const record = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: upscaled.id,
      inputs: { scale: 2 },
    })

    await tools.saveTool(record)
    await runLocalTool(record.id, new AbortController().signal)

    const saved = await tools.getTool(record.id)

    expect(saved?.status).toBe('completed')
    expect(saved?.savedAs).toBeUndefined()

    const stack = await stacks.readEditStack(card.recordId)

    const toolVersions = stack?.versions.filter((version) => {
      return version.toolId === record.id
    })

    expect(toolVersions).toHaveLength(1)

    const generated = await generations.listGenerations()

    expect(generated).toEqual([])
  })
})

describe('remote tool version destination', () => {
  it('downloads a remote url output into a version on the source record', async () => {
    const { card, upscaled } = await fixtures.createThreeVersionStack(ROOT)

    const base = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: upscaled.id,
      inputs: { scale: 2 },
    })

    const record = {
      ...base,
      engine: 'custom' as const,
      destination: 'version' as const,
      status: 'saving' as const,
      binding: {
        provider: 'custom' as const,
        endpointId: 'endpoint-one',
        modelId: 'custom-upscale',
        pricing: { mode: 'model' as const, usd: 0 },
      },
      outputs: [
        {
          index: 0,
          kind: 'image' as const,
          file: 'https://example.com/out.png',
          role: 'primary' as const,
        },
      ],
    }

    const tempDir = path.join(ROOT, 'tmp', record.id)
    const tempFile = path.join(tempDir, 'result.png')

    downloadToolOutput.mockImplementation(async () => {
      await fs.mkdir(tempDir, { recursive: true })

      await sharp({ create: { width: 60, height: 40, channels: 4, background: '#ff0000' } })
        .png()
        .toFile(tempFile)

      return { file: tempFile, ext: '.png', width: 60, height: 40, hasAlpha: true }
    })

    await tools.saveTool(record)
    await completeSaving(record.id)

    const saved = await tools.getTool(record.id)

    expect(saved?.status).toBe('completed')
    expect(saved?.savedAs).toBeUndefined()
    expect(saved?.outputs[0]?.file.startsWith('http')).toBe(false)
    expect(await exists(tempFile)).toBe(false)

    const stack = await stacks.readEditStack(card.recordId)

    const toolVersions = stack?.versions.filter((version) => {
      return version.toolId === record.id
    })

    expect(toolVersions).toHaveLength(1)
    expect(toolVersions?.[0]?.parentId).toBe(upscaled.id)
  })
})

describe('upload source tool outputs', () => {
  const sourceBytes = sharp({
    create: { width: 40, height: 30, channels: 3, background: '#336699' },
  })
    .png()
    .toBuffer()

  async function saveSourceUpload(): Promise<string> {
    const upload = await uploads.saveFileUpload({
      bytes: await sourceBytes,
      originalName: 'source.png',
      sha256: 'b'.repeat(64),
      width: 40,
      height: 30,
    })

    return upload.id
  }

  it('downloads a remote result url instead of copying it', async () => {
    const uploadId = await saveSourceUpload()

    const record = {
      ...fixtures.toolRecord({
        card: { recordId: 'unused', outputId: 'unused' },
        role: 'upscale',
        fromVersionId: null,
        inputs: { scale: 2 },
      }),
      engine: 'custom' as const,
      source: { uploadId },
      destination: 'new-item' as const,
      status: 'saving' as const,
      binding: {
        provider: 'custom' as const,
        endpointId: 'endpoint-one',
        modelId: 'custom-upscale',
        pricing: { mode: 'model' as const, usd: 0 },
      },
      outputs: [
        {
          index: 0,
          kind: 'image' as const,
          file: 'https://example.com/out.png',
          role: 'primary' as const,
        },
      ],
    }

    const tempDir = path.join(ROOT, 'tmp', record.id)
    const tempFile = path.join(tempDir, 'result.png')

    downloadToolOutput.mockReset()

    downloadToolOutput.mockImplementation(async () => {
      await fs.mkdir(tempDir, { recursive: true })

      await sharp({ create: { width: 80, height: 60, channels: 4, background: '#ff0000' } })
        .png()
        .toFile(tempFile)

      return { file: tempFile, ext: '.png', width: 80, height: 60, hasAlpha: true }
    })

    await tools.saveTool(record)
    await completeSaving(record.id)

    expect(downloadToolOutput).toHaveBeenCalledTimes(1)

    await expectSavedUpload({ recordId: record.id, width: 80, height: 60 })
  })

  it('copies a local result path without downloading it', async () => {
    const uploadId = await saveSourceUpload()
    const localDir = path.join(ROOT, 'tmp', 'local-result')
    const localFile = path.join(localDir, 'result.png')

    await fs.mkdir(localDir, { recursive: true })

    await sharp({ create: { width: 50, height: 40, channels: 3, background: '#00ff00' } })
      .png()
      .toFile(localFile)

    const record = {
      ...fixtures.toolRecord({
        card: { recordId: 'unused', outputId: 'unused' },
        role: 'upscale',
        fromVersionId: null,
        inputs: { scale: 2 },
      }),
      source: { uploadId },
      destination: 'new-item' as const,
      status: 'saving' as const,
      outputs: [
        {
          index: 0,
          kind: 'image' as const,
          file: localFile,
          role: 'primary' as const,
          width: 50,
          height: 40,
        },
      ],
    }

    downloadToolOutput.mockReset()

    await tools.saveTool(record)
    await completeSaving(record.id)

    expect(downloadToolOutput).not.toHaveBeenCalled()

    const saved = await tools.getTool(record.id)

    expect(saved?.status).toBe('completed')

    if (isNil(saved?.savedAs)) {
      throw new Error('Expected the upload run to save a new image')
    }

    const image = await images.getImage(saved.savedAs)

    const output = image?.outputs[0]

    expect(output?.status).toBe('saved')

    if (isNil(output) || output.status !== 'saved') {
      return
    }

    expect(output.width).toBe(50)
  })
})
