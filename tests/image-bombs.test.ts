import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { crc32 } from 'node:zlib'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { SHARP_INPUT_OPTIONS } from '@/server/media/sharp'

const DIR = path.join(os.tmpdir(), `image-bombs-${process.pid}-${Date.now()}`)

const holder = vi.hoisted(() => {
  const state: { bomb: Buffer | null } = { bomb: null }

  return state
})

vi.mock('@/server/providers/custom/result', () => {
  return {
    fetchCustomResultBuffer: async () => {
      return holder.bomb ?? Buffer.alloc(0)
    },
  }
})

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return {
    getEndpoint: async () => {
      return {
        id: 'ep1',
        label: 'ep1',
        badge: 'CU1',
        baseUrl: 'http://127.0.0.1:8188',
        enabled: true,
        pricing: { mode: 'model', usd: 0 },
        instanceId: null,
        lastHealth: null,
      }
    },
  }
})

const { downloadToolOutput } = await import('@/server/jobs/tool-output-download')
const { readMaskPng } = await import('@/server/tools/mask/image')
const { probe } = await import('@/server/services/upload-probe')
const { ToolRecordSchema } = await import('@/core/schemas/tool-record')

/**
 * A valid 1x1 PNG with the IHDR dimensions rewritten to 100k x 100k.
 */
async function bombPng(): Promise<Buffer> {
  const png = await sharp({
    create: { width: 1, height: 1, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .png()
    .toBuffer()

  const bomb = Buffer.from(png)

  bomb.writeUInt32BE(100_000, 16)
  bomb.writeUInt32BE(100_000, 20)

  const crc = crc32(bomb.subarray(12, 29))

  bomb.writeUInt32BE(crc >>> 0, 29)

  return bomb
}

let bomb: Buffer

beforeAll(async () => {
  await fs.mkdir(DIR, { recursive: true })

  bomb = await bombPng()
  holder.bomb = bomb
})

afterAll(async () => {
  await fs.rm(DIR, { recursive: true, force: true })
})

describe('decompression bombs', () => {
  it('sharp rejects the declared size over the shared cap', async () => {
    await expect(sharp(bomb, SHARP_INPUT_OPTIONS).metadata()).rejects.toThrow(/pixel limit/)
  })

  it('the upload probe rejects the declared size', async () => {
    const file = path.join(DIR, 'bomb.png')

    await fs.writeFile(file, bomb)

    await expect(probe(file, 'image')).rejects.toThrow(/too large/)
  })

  it('the mask reader rejects the declared size', async () => {
    await expect(readMaskPng(bomb)).rejects.toThrow(/pixel limit/)
  })

  it('a downloaded tool output rejects the declared size', async () => {
    const record = ToolRecordSchema.parse({
      id: randomUUID(),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      role: 'upscale',
      engine: 'custom',
      source: { uploadId: 'upload-1' },
      inputs: { scale: 2 },
      binding: {
        provider: 'custom',
        endpointId: 'ep1',
        modelId: 'upscale-model',
        pricing: { mode: 'model', usd: 0 },
      },
      status: 'running',
      cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
      outputs: [],
    })

    await expect(
      downloadToolOutput({
        record,
        output: {
          index: 0,
          kind: 'image',
          file: 'http://127.0.0.1:8188/upai/files/out.png',
          role: 'primary',
        },
      }),
    ).rejects.toThrow(/pixel limit/)
  })
})
