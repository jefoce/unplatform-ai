import { createHash, randomUUID } from 'node:crypto'

import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import { writeMaskBytes } from '@/server/masks/files'
import { saveFileUpload } from '@/server/repos/uploads'
import { maskWireFor } from '@/server/tools/mask/run'

const FILE_URL = vi.hoisted(() => {
  return `upai-upload:${'a'.repeat(64)}`
})

vi.mock('@/server/providers/custom/custom-endpoint-upload', () => {
  return {
    ensureFileRef: () => {
      return Promise.resolve(FILE_URL)
    },
  }
})

const ENDPOINT: CustomEndpoint = {
  id: 'ep-mask',
  label: 'Local',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
  enabled: true,
  pricing: { mode: 'model', usd: 0 },
  instanceId: null,
  lastHealth: null,
}

const SIZE = 8

type FixtureRole = 'clean_up' | 'inpaint' | 'upscale'

let sourceUploadId: string
let maskId: string

async function png(): Promise<Buffer> {
  return sharp(Buffer.alloc(SIZE * SIZE * 3).fill(255), {
    raw: { width: SIZE, height: SIZE, channels: 3 },
  })
    .png()
    .toBuffer()
}

beforeAll(async () => {
  const source = await png()

  const uploaded = await saveFileUpload({
    bytes: source,
    originalName: 'source.png',
    sha256: createHash('sha256').update(source).digest('hex'),
    width: SIZE,
    height: SIZE,
  })

  sourceUploadId = uploaded.id
  maskId = await writeMaskBytes(await png())
})

function toolInputs(role: FixtureRole): ToolInputs {
  if (role === 'clean_up') {
    return { engine: 'fast', maskId: '' }
  }

  if (role === 'upscale') {
    return { scale: 2 }
  }

  return { prompt: '' }
}

function toolRecord(role: FixtureRole): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role,
    engine: 'custom',
    source: { uploadId: sourceUploadId },
    inputs: toolInputs(role),
    masks: [maskId],
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

function wireFor(role: FixtureRole): ReturnType<typeof maskWireFor> {
  return maskWireFor({
    record: toolRecord(role),
    endpoint: ENDPOINT,
    signal: new AbortController().signal,
  })
}

describe('mask run wire', () => {
  it('sends one single-mode mask bound to image 1 for clean up', async () => {
    const wires = await wireFor('clean_up')

    expect(wires).toEqual([{ index: 1, image_index: 1, url: FILE_URL }])
  })

  it('keeps the inpaint mask wire unchanged', async () => {
    const wires = await wireFor('inpaint')

    expect(wires).toEqual([{ index: 1, image_index: 1, url: FILE_URL }])
  })

  it('sends no mask for a role that takes none', async () => {
    const wires = await wireFor('upscale')

    expect(wires).toBeUndefined()
  })
})
