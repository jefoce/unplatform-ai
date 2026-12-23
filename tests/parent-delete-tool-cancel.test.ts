/* eslint-disable max-lines, max-lines-per-function -- parent delete cases share one fixture */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ConstantsModule from '@/core/constants'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as GenerationActions from '@/server/jobs/generation-actions'
import type * as ToolQueue from '@/server/jobs/tool-queue'
import type * as GenerationsRepo from '@/server/repos/generations'
import type * as ImagesRepo from '@/server/repos/images'
import type * as ToolsRepo from '@/server/repos/tools'
import type * as ImageActions from '@/server/services/image-actions'
import type * as ToolRunOutputs from '@/server/tools/tool-run-outputs'

const ROOT = await fs.mkdtemp(
  path.join(os.tmpdir(), `cf-parent-delete-tool-cancel-${process.pid}-`),
)

const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

const mocks = vi.hoisted(() => {
  return {
    cancelRemote: vi.fn(),
    endpoint: {
      id: 'cu1',
      label: 'CU1',
      badge: 'CU1',
      baseUrl: 'http://127.0.0.1:8188',
      enabled: true,
      pricing: { mode: 'model' as const, usd: 0 },
      instanceId: null,
      lastHealth: null,
    },
  }
})

vi.mock('@/core/constants', async (importOriginal) => {
  const actual = await importOriginal<typeof ConstantsModule>()

  return { ...actual, TOOL_CANCEL_WAIT_MS: 250 }
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

vi.mock('@/server/providers/custom/job-client', () => {
  return {
    cancelRemoteJobQuietly: mocks.cancelRemote,
    pollRemoteJob: vi.fn(),
  }
})

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return {
    getEndpoint: async (id: string) => {
      return id === mocks.endpoint.id ? mocks.endpoint : null
    },
    getEndpointSync: (id: string) => {
      return id === mocks.endpoint.id ? mocks.endpoint : null
    },
    getEndpointsSync: () => {
      return [mocks.endpoint]
    },
    getEndpointToken: () => {
      return null
    },
  }
})

let tools: typeof ToolsRepo
let images: typeof ImagesRepo
let generations: typeof GenerationsRepo
let queue: typeof ToolQueue
let runOutputs: typeof ToolRunOutputs
let imageActions: typeof ImageActions
let generationActions: typeof GenerationActions

async function load(): Promise<void> {
  tools = await import('@/server/repos/tools')
  images = await import('@/server/repos/images')
  generations = await import('@/server/repos/generations')
  queue = await import('@/server/jobs/tool-queue')
  runOutputs = await import('@/server/tools/tool-run-outputs')
  imageActions = await import('@/server/services/image-actions')
  generationActions = await import('@/server/jobs/generation-actions')
}

const { imageRecord } = await import('./helpers/image-record')
const { savedOutput } = await import('./helpers/mask-attached')
const { storedRecord } = await import('./helpers/stored-record')

await load()

beforeEach(() => {
  mocks.cancelRemote.mockReset()
})

afterAll(async () => {
  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }

  await fs.rm(ROOT, { recursive: true, force: true })
})

function toolRecord(overrides: Partial<ToolRecord> = {}): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'custom',
    source: { recordKind: 'image', recordId: randomUUID() },
    fromVersionId: null,
    inputs: { scale: 2 },
    binding: {
      provider: 'custom',
      endpointId: 'cu1',
      modelId: 'model-one',
      pricing: { mode: 'model', usd: 0 },
    },
    status: 'running',
    sessionId: 'job-parent',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
    ...overrides,
  }
}

function waitForAbort(signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    signal.addEventListener('abort', () => {
      resolve()
    })
  })
}

async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

async function seedImage(id: string): Promise<string> {
  const record = imageRecord({
    id,
    status: 'completed',
    outputs: [savedOutput(id)],
  })

  const file = path.join(ROOT, 'images', `${id}-0.png`)

  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, 'png')
  await images.saveImage(record)

  return file
}

async function scratchFile(toolId: string): Promise<string> {
  const dir = runOutputs.runScratchDirPath(toolId)

  await fs.mkdir(dir, { recursive: true })

  const file = path.join(dir, 'part.bin')

  await fs.writeFile(file, 'partial')

  return file
}

describe('parent deletes wait for active tool children', () => {
  it('cancels an active remote tool child and waits for ack and settlement before deleting an image', async () => {
    const imageId = randomUUID()
    const imageFile = await seedImage(imageId)

    const tool = toolRecord({
      source: { recordKind: 'image', recordId: imageId },
      sessionId: 'job-image-child',
    })

    const scratch = await scratchFile(tool.id)

    await tools.saveTool(tool)

    const started = Promise.withResolvers<void>()
    const aborted = Promise.withResolvers<void>()
    const settle = Promise.withResolvers<void>()
    const ack = Promise.withResolvers<boolean>()

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)
      aborted.resolve()
      await settle.promise

      return 'done'
    })

    const running = queue.startTool(tool.id)

    await started.promise

    mocks.cancelRemote.mockImplementation(() => {
      return ack.promise
    })

    const deleting = imageActions.deleteImage(imageId)

    await vi.waitFor(
      () => {
        expect(mocks.cancelRemote).toHaveBeenCalledTimes(1)
      },
      { interval: 5 },
    )

    expect(mocks.cancelRemote.mock.calls[0]?.[0]).toMatchObject({
      endpoint: expect.objectContaining({ id: 'cu1' }),
      path: '/api/v1/images/jobs/job-image-child/cancel',
    })

    await aborted.promise

    expect(await images.getImage(imageId)).not.toBeNull()
    expect(await exists(imageFile)).toBe(true)

    ack.resolve(true)

    await new Promise((resolve) => {
      setImmediate(resolve)
    })

    expect(await images.getImage(imageId)).not.toBeNull()
    expect(await exists(imageFile)).toBe(true)

    settle.resolve()

    expect(await deleting).toBe('deleted')
    expect(await images.getImage(imageId)).toBeNull()
    expect(await tools.getTool(tool.id)).toBeNull()
    expect(await exists(imageFile)).toBe(false)
    expect(await exists(scratch)).toBe(false)

    await running
  })

  it('refuses an image delete with 409 and keeps parent and child when the cancel stays unconfirmed', async () => {
    const imageId = randomUUID()
    const imageFile = await seedImage(imageId)

    const tool = toolRecord({
      source: { recordKind: 'image', recordId: imageId },
      sessionId: 'job-image-hang',
    })

    const scratch = await scratchFile(tool.id)

    await tools.saveTool(tool)

    const started = Promise.withResolvers<void>()
    const never = new Promise<never>(() => {})

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)
      await never

      return 'done'
    })

    void queue.startTool(tool.id)
    await started.promise

    mocks.cancelRemote.mockImplementation(() => {
      return new Promise<boolean>(() => {})
    })

    await expect(imageActions.deleteImage(imageId)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/cancel.*not.*confirm|provider/i),
    })

    expect(await images.getImage(imageId)).not.toBeNull()
    expect(await exists(imageFile)).toBe(true)
    expect((await tools.getTool(tool.id))?.status).toBe('cancel_unconfirmed')
    expect(await exists(scratch)).toBe(true)
  })

  it('cancels an active tool child before deleting a generation', async () => {
    const generationId = randomUUID()
    const record = storedRecord(generationId)

    await generations.saveGeneration(record)

    const tool = toolRecord({
      role: 'smooth_motion',
      source: { recordKind: 'video', recordId: generationId },
      inputs: { mode: '2x' },
      sessionId: 'job-generation-child',
    })

    await tools.saveTool(tool)

    const started = Promise.withResolvers<void>()

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)

      return 'done'
    })

    const running = queue.startTool(tool.id)

    await started.promise
    mocks.cancelRemote.mockResolvedValue(true)

    expect(await generationActions.deleteGeneration(generationId)).toBe('deleted')
    expect(await generations.getGeneration(generationId)).toBeNull()
    expect(await tools.getTool(tool.id)).toBeNull()
    expect(mocks.cancelRemote).toHaveBeenCalledTimes(1)

    await running
  })

  it('refuses a generation delete with 409 and keeps parent and child when the cancel stays unconfirmed', async () => {
    const generationId = randomUUID()
    const record = storedRecord(generationId)

    await generations.saveGeneration(record)

    const tool = toolRecord({
      role: 'smooth_motion',
      source: { recordKind: 'video', recordId: generationId },
      inputs: { mode: '2x' },
      sessionId: 'job-generation-hang',
    })

    await tools.saveTool(tool)

    const started = Promise.withResolvers<void>()
    const never = new Promise<never>(() => {})

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)
      await never

      return 'done'
    })

    void queue.startTool(tool.id)
    await started.promise

    mocks.cancelRemote.mockImplementation(() => {
      return new Promise<boolean>(() => {})
    })

    await expect(generationActions.deleteGeneration(generationId)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/cancel.*not.*confirm|provider/i),
    })

    expect(await generations.getGeneration(generationId)).not.toBeNull()
    expect((await tools.getTool(tool.id))?.status).toBe('cancel_unconfirmed')
  })
})
