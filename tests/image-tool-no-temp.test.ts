import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolRole } from '@/core/tools/tool-types'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as MasksModule from '@/server/masks/files'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'

const ROOT = path.join(os.tmpdir(), `cf-image-no-temp-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const MOCK_ENV = ['UPSCALE_MOCK', 'MATTING_MOCK', 'CLEAN_UP_MOCK', 'RESTORE_MOCK', 'BLUR_MOCK']

const PREVIOUS_MOCK = Object.fromEntries(
  MOCK_ENV.map((key) => {
    return [key, process.env[key]]
  }),
)

process.env.STORAGE_ROOT = ROOT

for (const key of MOCK_ENV) {
  process.env[key] = '1'
}

let runLocalTool: typeof RunLocalModule.runLocalTool
let images: typeof ImagesModule
let tools: typeof ToolsModule
let writeMaskPng: typeof MasksModule.writeMaskPng
let storageTmpDir = ''

interface ImageRecordParams {
  recordId: string
  outputId: string
  file: string
  width: number
  height: number
}

function imageRecord(params: ImageRecordParams): ImageRecord {
  const { recordId, outputId, file, width, height } = params
  const now = new Date().toISOString()

  return {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'mock', title: 'Mock', slug: 'mock' },
    input: {
      presetId: 'mock',
      prompt: 'a plain card',
      count: 1,
      aspectRatio: '2:1',
      resolution: null,
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [
      {
        id: outputId,
        index: 0,
        status: 'saved',
        file,
        mediaType: 'image/png',
        width,
        height,
        bytes: 0,
        favorite: false,
        seed: null,
      },
    ],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'mock',
      billed: true,
    },
  }
}

interface ToolRecordParams {
  toolId: string
  role: ToolRole
  recordId: string
  outputId: string
  inputs: ToolInputs
}

function toolRecord(params: ToolRecordParams): ToolRecord {
  const { toolId, role, recordId, outputId, inputs } = params
  const now = new Date().toISOString()

  return {
    id: toolId,
    createdAt: now,
    updatedAt: now,
    role,
    engine: 'builtin',
    source: { recordKind: 'image', recordId, outputId },
    inputs,
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

const WIDTH = 48
const HEIGHT = 32

async function createCard(isGray: boolean): Promise<{ recordId: string; outputId: string }> {
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = `${recordId}-0.png`
  const source = path.join(ROOT, 'images', file)

  const background = isGray
    ? { r: 120, g: 120, b: 120, alpha: 1 }
    : { r: 200, g: 100, b: 50, alpha: 0.5 }

  await fs.mkdir(path.join(ROOT, 'images'), { recursive: true })

  await sharp({
    create: { width: WIDTH, height: HEIGHT, channels: 4, background },
  })
    .png()
    .toFile(source)

  await images.saveImage(imageRecord({ recordId, outputId, file, width: WIDTH, height: HEIGHT }))

  return { recordId, outputId }
}

async function maskDataUrl(): Promise<string> {
  const raw = Buffer.alloc(WIDTH * HEIGHT)
  const left = Math.round(WIDTH * 0.25)
  const right = Math.round(WIDTH * 0.75)

  for (let y = 8; y < HEIGHT - 8; y += 1) {
    for (let x = left; x < right; x += 1) {
      raw[y * WIDTH + x] = 255
    }
  }

  const png = await sharp(raw, { raw: { width: WIDTH, height: HEIGHT, channels: 1 } })
    .png()
    .toBuffer()

  return `data:image/png;base64,${png.toString('base64')}`
}

interface ToolCase {
  name: string
  role: ToolRole
  inputs: ToolInputs
  isGray?: boolean
}

const JSON_WRITE = /\.json(\.tmp-[0-9a-f-]+)?$/u

function unexpectedWrite(file: string, editDir: string): boolean {
  if (file.startsWith(`${storageTmpDir}${path.sep}`)) {
    return true
  }

  if (JSON_WRITE.test(file)) {
    return false
  }

  return !file.startsWith(`${editDir}${path.sep}`)
}

async function runCase(testCase: ToolCase): Promise<void> {
  const card = await createCard(testCase.isGray ?? false)
  const toolId = randomUUID()

  await tools.saveTool(
    toolRecord({ toolId, role: testCase.role, ...card, inputs: testCase.inputs }),
  )

  const spy = vi.spyOn(fs, 'writeFile')
  let saved: ToolRecord | null = null
  let written: string[] = []

  try {
    await runLocalTool(toolId, new AbortController().signal)
    saved = await tools.getTool(toolId)
  } finally {
    written = spy.mock.calls.map(([file]) => {
      return String(file)
    })

    spy.mockRestore()
  }

  expect(saved?.status, testCase.name).toBe('completed')

  const editDir = path.join(ROOT, 'edits', card.recordId)

  const unexpected = written.filter((file) => {
    return unexpectedWrite(file, editDir)
  })

  expect(unexpected, `${testCase.name} wrote ${unexpected.join(', ')}`).toEqual([])
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  images = await import('@/server/repos/images')
  tools = await import('@/server/repos/tools')
  writeMaskPng = (await import('@/server/masks/files')).writeMaskPng
  storageTmpDir = (await import('@/server/paths')).STORAGE_TMP_DIR
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  for (const key of MOCK_ENV) {
    process.env[key] = PREVIOUS_MOCK[key]
  }

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('image tools write only their final output', () => {
  it('keeps upscale, matting, clean up, restore, denoise, colorize and blur in memory', async () => {
    const mask = await maskDataUrl()
    const maskId = await writeMaskPng(mask)

    const cases: ToolCase[] = [
      { name: 'upscale', role: 'upscale', inputs: { scale: 2 } },
      { name: 'remove background', role: 'remove_background', inputs: { edge: 'soft' } },
      { name: 'clean up', role: 'clean_up', inputs: { engine: 'fast', maskId } },
      { name: 'restore', role: 'restore', inputs: { kind: 'faces' } },
      { name: 'denoise', role: 'restore', inputs: { kind: 'denoise' } },
      { name: 'colorize', role: 'restore', inputs: { kind: 'colorize' }, isGray: true },
      { name: 'blur background', role: 'blur_background', inputs: { strength: 40 } },
    ]

    for (const testCase of cases) {
      await runCase(testCase)
    }
  })
})
