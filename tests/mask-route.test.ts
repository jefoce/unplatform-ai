import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import type { EditStack } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import { type ToolRecord, ToolRecordSchema } from '@/core/schemas/tool-record'

const ROOT = await mkdtemp(path.join(os.tmpdir(), 'upai-mask-apply-'))

process.env.STORAGE_ROOT = ROOT
delete process.env.APP_TOKEN

vi.mock('@/server/session', () => {
  return {
    desktopMode: () => {
      return true
    },
    isDesktopMode: () => {
      return true
    },
    hasSession: () => {
      return true
    },
  }
})

vi.mock('@/server/secrets', () => {
  return {
    getSecret: () => {
      return null
    },
    secretsReady: async () => {},
    secretsReadyForRead: async () => {},
  }
})

const recordId = randomUUID()
const outputId = randomUUID()
const width = 8
const height = 4
const sourceName = `${outputId}.png`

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
      prompt: 'a blue field',
      count: 1,
      aspectRatio: '1:1',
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

function request(body: unknown): Request {
  return new Request('http://127.0.0.1:3000/api/tools/mask', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
    },
    body: JSON.stringify(body),
  })
}

function toolRequest(body: unknown): Request {
  return new Request('http://127.0.0.1:3000/api/tools', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
    },
    body: JSON.stringify(body),
  })
}

function inpaintBody(overrides: Record<string, unknown> = {}): unknown {
  return {
    role: 'inpaint',
    engine: 'custom',
    source: { uploadId: randomUUID() },
    fromVersionId: null,
    inputs: { prompt: 'Clean up the marked area' },
    binding: {
      provider: 'custom',
      endpointId: null,
      modelId: 'demo.clean-up',
      pricing: { mode: 'model', usd: 0 },
    },
    ...overrides,
  }
}

function maskValues(): Uint8Array {
  return Uint8Array.from({ length: width * height }, (_, index) => {
    return index % width === 0 ? 0 : 255
  })
}

async function maskDataUrl(values: Uint8Array): Promise<string> {
  const png = await sharp(values, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer()

  return `data:image/png;base64,${png.toString('base64')}`
}

let POST: (request: Request) => Promise<Response>
let toolsPost: (request: Request) => Promise<Response>
let saveImage: (record: ImageRecord) => Promise<ImageRecord>
let loadImage: (recordId: string) => Promise<ImageRecord | null>
let readEditStack: (recordId: string) => Promise<EditStack | null>

beforeAll(async () => {
  await mkdir(path.join(ROOT, 'images'), { recursive: true })

  await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 40, g: 90, b: 160 },
    },
  })
    .png()
    .toFile(path.join(ROOT, 'images', sourceName))

  const images = await import('@/server/repos/images')
  const stacks = await import('@/server/repos/edit-stacks')
  const route = await import('@/app/api/tools/mask/route')
  const toolsRoute = await import('@/app/api/tools/route')

  saveImage = images.saveImage
  loadImage = images.loadImage
  readEditStack = stacks.readEditStack
  POST = route.POST
  toolsPost = toolsRoute.POST

  await saveImage(imageRecord({ recordId, outputId, file: sourceName, width, height }))
})

describe('POST /api/tools/mask', () => {
  it('attaches the mask set to the root version without adding a version', async () => {
    const mask = maskValues()

    const response = await POST(
      request({ recordId, versionId: null, masks: [await maskDataUrl(mask)] }),
    )

    const body = (await response.json()) as { maskRefs: string[] }

    expect(response.status).toBe(200)
    expect(body.maskRefs.length).toBe(1)

    const stack = await readEditStack(recordId)

    if (isNil(stack)) {
      throw new Error('Edit stack was not created')
    }

    expect(stack.versions.length).toBe(1)
    expect(stack.versions[0]?.masks).toEqual(body.maskRefs)

    const record = await loadImage(recordId)

    if (isNil(record)) {
      throw new Error('Image record was not found')
    }

    expect(record.edits?.count).toBe(1)
  })

  it('rejects a mask with the wrong size', async () => {
    const mask = new Uint8Array(2 * 2).fill(255)

    const png = await sharp(mask, { raw: { width: 2, height: 2, channels: 1 } })
      .png()
      .toBuffer()

    const response = await POST(
      request({
        recordId,
        versionId: null,
        masks: [`data:image/png;base64,${png.toString('base64')}`],
      }),
    )

    expect(response.status).toBe(400)
  })

  it('rejects a record that does not exist', async () => {
    const response = await POST(
      request({
        recordId: randomUUID(),
        versionId: null,
        masks: [await maskDataUrl(maskValues())],
      }),
    )

    expect(response.status).toBe(404)
  })
})

describe('POST /api/tools with a mask', () => {
  it('stores the uploaded mask id on the tool record', async () => {
    const maskId = randomUUID()

    const response = await toolsPost(toolRequest(inpaintBody({ masks: [maskId] })))

    expect(response.status).toBe(201)

    const record: ToolRecord = ToolRecordSchema.parse(await response.json())

    expect(record.masks).toEqual([maskId])
  })

  it('rejects a masked tool with no mask before queueing', async () => {
    const response = await toolsPost(toolRequest(inpaintBody()))
    const body = (await response.json()) as { error: string }

    expect(response.status).toBe(400)
    expect(body.error).toMatch(/mask/i)
  })
})
