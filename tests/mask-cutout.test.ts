import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import type { EditStack } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'

const ROOT = await mkdtemp(path.join(os.tmpdir(), 'upai-mask-cutout-'))
const width = 8
const height = 4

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

interface ImageRecordParams {
  recordId: string
  outputId: string
  file: string
}

function imageRecord(params: ImageRecordParams): ImageRecord {
  const { recordId, outputId, file } = params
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
let saveImage: (record: ImageRecord) => Promise<ImageRecord>
let loadImage: (recordId: string) => Promise<ImageRecord | null>
let readEditStack: (recordId: string) => Promise<EditStack | null>

async function makeRecord(): Promise<{ recordId: string; outputId: string }> {
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = `${outputId}.png`

  await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 40, g: 90, b: 160 },
    },
  })
    .png()
    .toFile(path.join(ROOT, 'images', file))

  await saveImage(imageRecord({ recordId, outputId, file }))

  return { recordId, outputId }
}

beforeAll(async () => {
  await mkdir(path.join(ROOT, 'images'), { recursive: true })

  const images = await import('@/server/repos/images')
  const stacks = await import('@/server/repos/edit-stacks')
  const route = await import('@/app/api/tools/mask/route')

  saveImage = images.saveImage
  loadImage = images.loadImage
  readEditStack = stacks.readEditStack
  POST = route.POST
})

async function alphaOf(recordId: string, file: string): Promise<number[]> {
  const raw = await sharp(await readFile(path.join(ROOT, 'edits', recordId, file)))
    .ensureAlpha()
    .raw()
    .toBuffer()

  const values: number[] = []

  for (let index = 3; index < raw.length; index += 4) {
    values.push(raw[index] ?? 0)
  }

  return values
}

describe('POST /api/tools/mask', () => {
  it('cuts out the masked area into a new alpha version', async () => {
    const { recordId, outputId } = await makeRecord()
    const mask = maskValues()

    const response = await POST(
      request({
        recordId,
        versionId: outputId,
        mask: await maskDataUrl(mask),
        mode: 'cutout',
      }),
    )

    const body = (await response.json()) as { versionId: string }

    expect(response.status).toBe(201)

    const stack = await readEditStack(recordId)

    if (isNil(stack)) {
      throw new Error('Edit stack was not created')
    }

    const version = stack.versions.at(1)

    if (isNil(version)) {
      throw new Error('Cut-out version was not created')
    }

    expect(version.hasAlpha).toBe(true)
    expect(version.label).toBe('Cut out')

    expect(await alphaOf(recordId, `${body.versionId}.png`)).toEqual(
      Array.from(mask, (value) => {
        return 255 - value
      }),
    )
  })

  it('attaches a mask set to the version without a new version', async () => {
    const { recordId, outputId } = await makeRecord()
    const masks = [await maskDataUrl(maskValues()), await maskDataUrl(maskValues())]

    const response = await POST(request({ recordId, versionId: outputId, masks, mode: 'attach' }))
    const body = (await response.json()) as { maskRefs: string[] }

    expect(response.status).toBe(200)
    expect(body.maskRefs).toHaveLength(2)

    const stack = await readEditStack(recordId)

    if (isNil(stack)) {
      throw new Error('Edit stack was not created')
    }

    expect(stack.versions).toHaveLength(1)

    const version = stack.versions[0]

    if (isNil(version)) {
      throw new Error('Original version was not created')
    }

    expect(version.masks).toEqual(body.maskRefs)

    const record = await loadImage(recordId)

    if (isNil(record)) {
      throw new Error('Image record was not found')
    }

    expect(record.edits?.count).toBe(1)

    const maskRef = body.maskRefs[0]

    if (isNil(maskRef)) {
      throw new Error('Mask ref was not returned')
    }

    const metadata = await sharp(await readFile(path.join(ROOT, maskRef))).metadata()

    expect(metadata.channels).toBe(1)
  })
})
