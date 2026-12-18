import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import { type ImageRecord, ImageRecordSchema } from '../src/core/schemas/image-record'
import type { ToolRecord } from '../src/core/schemas/tool-record'
import {
  RESTORE_COLOR_EXISTS_MESSAGE,
  RESTORE_NO_FACES_MESSAGE,
} from '../src/core/tools/restore-gate'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-restore-run-'))

process.env.STORAGE_ROOT = root
process.env.RESTORE_MOCK = '1'

const edits = await import('../src/server/repos/edit-stacks')
const images = await import('../src/server/repos/images')
const tools = await import('../src/server/repos/tools')
const local = await import('../src/server/jobs/tool-run-local')
const outputs = await import('../src/server/jobs/tool-run-store')
const mock = await import('../src/server/tools/restore/mock')
const run = await import('../src/server/tools/restore/run')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function imageRecord(id: string): ImageRecord {
  const now = '2026-01-01T00:00:00.000Z'

  return ImageRecordSchema.parse({
    id,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'gemini-3.1-flash-image', title: 'Nano Banana 2', slug: 'gemini-3-1-flash' },
    input: {
      presetId: 'gemini-3.1-flash-image',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'unknown',
      billed: false,
    },
  })
}

function version(params: {
  id: string
  recordId: string
  parentId: string | null
  label: string
  hasAlpha?: boolean
}): EditVersion {
  const { id, recordId, parentId, label, hasAlpha = false } = params

  return {
    id,
    parentId,
    toolId: 'original',
    file: `edits/${recordId}/${id}.png`,
    width: 96,
    height: 96,
    hasAlpha,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

interface SeedParams {
  red?: number
  green?: number
  blue?: number
  alpha?: number
}

async function seed(params: SeedParams = {}): Promise<EditStack> {
  const { red = 120, green = 120, blue = 120, alpha } = params
  const recordId = randomUUID()
  const rootId = randomUUID()
  const viewedId = randomUUID()
  const dir = path.join(root, 'edits', recordId)
  const hasAlpha = !isNil(alpha)

  await fs.mkdir(dir, { recursive: true })

  const background = hasAlpha ? { r: red, g: green, b: blue, alpha } : { r: red, g: green, b: blue }

  const png = await sharp({
    create: { width: 96, height: 96, channels: hasAlpha ? 4 : 3, background },
  })
    .png()
    .toBuffer()

  await fs.writeFile(path.join(dir, `${rootId}.png`), png)
  await fs.writeFile(path.join(dir, `${viewedId}.png`), png)
  await images.saveImage(imageRecord(recordId))

  const stack: EditStack = {
    recordId,
    coverId: viewedId,
    versions: [
      version({ id: rootId, recordId, parentId: null, label: 'Original', hasAlpha }),
      version({ id: viewedId, recordId, parentId: rootId, label: 'Upscale 2x', hasAlpha }),
    ],
  }

  await edits.saveEditStack(stack)

  return stack
}

function toolRecord(params: {
  recordId: string
  fromVersionId: string
  kind?: 'faces' | 'denoise' | 'colorize'
}): ToolRecord {
  const now = '2026-01-01T00:00:00.000Z'

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: 'restore',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: params.recordId },
    fromVersionId: params.fromVersionId,
    inputs: { kind: params.kind ?? 'faces' },
    status: 'running',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
    outputs: [],
  }
}

describe('restore run', () => {
  it('parents on the viewed version and keeps the source size', async () => {
    const stack = await seed()
    const viewed = stack.versions[1]

    if (viewed === undefined) {
      throw new Error('seed stack has no viewed version')
    }

    const tool = toolRecord({ recordId: stack.recordId, fromVersionId: viewed.id })

    await tools.saveTool(tool)
    const runOutputs = await run.runRestoreTool({ id: tool.id })

    await outputs.writeRunOutputs({
      record: tool,
      outputs: runOutputs,
      signal: new AbortController().signal,
    })

    const stored = await edits.readEditStack(stack.recordId)

    const created = stored?.versions.find((entry) => {
      return entry.toolId === tool.id
    })

    expect(created).toBeDefined()
    expect(created?.parentId).toBe(viewed.id)
    expect(created?.width).toBe(96)
    expect(created?.height).toBe(96)
    expect(created?.label).toBe('Restore faces')
  })

  it('completes a faces run that finds no faces', async () => {
    const stack = await seed()
    const viewed = stack.versions[1]

    if (viewed === undefined) {
      throw new Error('seed stack has no viewed version')
    }

    const tool = toolRecord({ recordId: stack.recordId, fromVersionId: viewed.id })
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    vi.spyOn(mock.mockRestoreDetector, 'detect').mockResolvedValue([])

    await tools.saveTool(tool)

    await local.runLocalTool(tool.id, AbortSignal.timeout(60_000))

    const stored = await tools.loadTool(tool.id)

    expect(stored?.status).toBe('completed')
    expect(stored?.outcome).toBe('no-faces')
    expect(stored?.message).toBe(RESTORE_NO_FACES_MESSAGE)
    expect(stored?.error).toBeUndefined()
    expect(stored?.outputs).toEqual([])
    expect(logged).not.toHaveBeenCalled()
  })
})

describe('restore output', () => {
  it('rejects colorize on a colour source and creates no version', async () => {
    const stack = await seed({ red: 200, green: 100, blue: 50 })
    const viewed = stack.versions[1]

    if (viewed === undefined) {
      throw new Error('seed stack has no viewed version')
    }

    const tool = toolRecord({
      recordId: stack.recordId,
      fromVersionId: viewed.id,
      kind: 'colorize',
    })

    await tools.saveTool(tool)
    await local.runLocalTool(tool.id, AbortSignal.timeout(60_000))

    const stored = await tools.loadTool(tool.id)

    expect(stored?.status).toBe('failed')
    expect(stored?.error).toBe(RESTORE_COLOR_EXISTS_MESSAGE)

    expect(
      (await edits.readEditStack(stack.recordId))?.versions.some((entry) => {
        return entry.toolId === tool.id
      }),
    ).toBe(false)
  })

  it('keeps the source alpha through a colorize run', async () => {
    const stack = await seed({ alpha: 0.5 })
    const viewed = stack.versions[1]

    if (viewed === undefined) {
      throw new Error('seed stack has no viewed version')
    }

    const tool = toolRecord({
      recordId: stack.recordId,
      fromVersionId: viewed.id,
      kind: 'colorize',
    })

    await tools.saveTool(tool)
    const [output] = await run.runRestoreTool({ id: tool.id })

    if (output === undefined || !('data' in output)) {
      throw new Error('colorize run produced no image data')
    }

    const decoded = await sharp(output.data)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    expect(output.hasAlpha).toBe(true)
    expect(decoded.data[3]).toBe(128)
  })

  it('leaves an opaque source opaque for every restore kind', async () => {
    for (const kind of ['faces', 'denoise', 'colorize'] as const) {
      const stack = await seed()
      const viewed = stack.versions[1]

      if (viewed === undefined) {
        throw new Error('seed stack has no viewed version')
      }

      const tool = toolRecord({ recordId: stack.recordId, fromVersionId: viewed.id, kind })

      await tools.saveTool(tool)
      const [output] = await run.runRestoreTool({ id: tool.id })

      if (output === undefined || !('data' in output)) {
        throw new Error(`${kind} run produced no image data`)
      }

      const decoded = await sharp(output.data)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })

      expect(output.hasAlpha).toBe(false)
      expect(decoded.data[3]).toBe(255)
    }
  })
})
