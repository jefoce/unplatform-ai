import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ImageResultItem } from '@/server/providers/types'
import type * as ImagesRepoModule from '@/server/repos/images'

import type { ImageRecord } from '../src/core/schemas/image-record'

const ROOT = path.join(os.tmpdir(), `cf-image-batch-save-${process.pid}-${Date.now()}`)
const IMAGES = path.join(ROOT, 'images')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

const control = vi.hoisted(() => {
  return {
    item: null as ImageResultItem | null,
    failNextSave: false,
    didFail: Promise.withResolvers<void>(),
    sibling: Promise.withResolvers<void>(),
    starts: [] as number[],
  }
})

vi.mock('@/server/repos/images', async () => {
  const actual = await vi.importActual<typeof ImagesRepoModule>('@/server/repos/images')

  return {
    ...actual,
    saveImage: async (record: ImageRecord) => {
      const hasSaved = record.outputs.some((output) => {
        return output.status === 'saved'
      })

      if (control.failNextSave && hasSaved) {
        control.failNextSave = false
        control.didFail.resolve()

        throw new Error('ENOSPC: no space left on device')
      }

      return actual.saveImage(record)
    },
  }
})

vi.mock('@/server/secrets', () => {
  return { secretsReady: async () => {} }
})

vi.mock('@/server/providers/registry', () => {
  return {
    getImageProvider: () => {
      return {
        id: 'openrouter',
        generate: async (params: { start: number }) => {
          control.starts.push(params.start)

          if (params.start === 1) {
            await control.sibling.promise
          }

          return { items: [control.item], costUsd: 0.01 }
        },
      }
    },
  }
})

const repo = await import('@/server/repos/images')
const { runImageSubmit } = await import('@/server/jobs/image-run')
const { mergeRecovered } = await import('@/server/jobs/image-output-helpers')
const { imageSendingCount } = await import('@/server/jobs/image-submit-queue')

beforeAll(async () => {
  const sharp = (await import('@/server/media/sharp')).default

  const png = await sharp({
    create: { width: 4, height: 4, channels: 3, background: '#44aa66' },
  })
    .png()
    .toBuffer()

  control.item = { b64: png.toString('base64'), mediaType: 'image/png' }
})

beforeEach(async () => {
  await fs.mkdir(IMAGES, { recursive: true })
  await repo.listImages()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

function record(): ImageRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: 'submitting',
    provider: 'openrouter',
    preset: { id: 'gemini-3.1-flash-image', title: 'Nano Banana 2', slug: 'gemini' },
    input: {
      presetId: 'gemini-3.1-flash-image',
      prompt: 'a cat',
      count: 2,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    submit: { stage: 'grace', notBefore: '2020-01-01T00:00:00.000Z' },
    outputs: [
      { id: randomUUID(), index: 0, status: 'pending' },
      { id: randomUUID(), index: 1, status: 'pending' },
    ],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: null,
      priceSource: 'mock',
      billed: null,
    },
  }
}

describe('image batch with one failed record write', () => {
  it('waits for the other call, then recovers both images without a second send', async () => {
    const saved = await repo.saveImage(record())

    control.failNextSave = true
    const run = runImageSubmit(saved.id)

    await control.didFail.promise

    await new Promise((resolve) => {
      setTimeout(resolve, 50)
    })

    expect((await repo.getImage(saved.id))?.status).toBe('saving')
    expect(imageSendingCount()).toBe(1)

    control.sibling.resolve()
    await run

    const done = await repo.getImage(saved.id)

    expect(done?.status).toBe('completed')

    expect(
      done?.outputs.map((output) => {
        return [output.id, output.status]
      }),
    ).toEqual(
      saved.outputs.map((output) => {
        return [output.id, 'saved']
      }),
    )

    expect(done?.cost.mayHaveBeenCharged).toBe(true)
    expect(imageSendingCount()).toBe(0)
    expect([...control.starts].sort()).toEqual([0, 1])
  })
})

describe('recovered image merge', () => {
  it('keeps an image that was saved after the disk scan', () => {
    const saved = {
      id: 'one',
      index: 0,
      status: 'saved' as const,
      file: 'one.png',
      mediaType: 'image/png' as const,
      width: 4,
      height: 4,
      bytes: 10,
      favorite: true,
      seed: null,
    }

    const pending = { id: 'two', index: 1, status: 'pending' as const }

    const stale = [
      { id: 'one', index: 0, status: 'failed' as const, error: 'old scan' },
      { id: 'two', index: 1, status: 'failed' as const, error: 'not found' },
    ]

    expect(mergeRecovered([saved, pending], stale)).toEqual([saved, stale[1]])
  })
})
