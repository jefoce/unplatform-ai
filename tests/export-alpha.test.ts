import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { rememberExportPath } from '@/server/services/export-tokens'

import type { ImageOutputMediaType, ImageRecord } from '../src/core/schemas/image-record'

const root = await mkdtemp(path.join(os.tmpdir(), 'upai-export-alpha-'))

process.env.STORAGE_ROOT = root
delete process.env.APP_TOKEN

const session = vi.hoisted(() => {
  return { required: true, desktop: true }
})

vi.mock('@/server/session', () => {
  return {
    desktopMode: () => {
      return session.required
    },
    isDesktopMode: () => {
      return session.desktop
    },
    hasSession: () => {
      return true
    },
  }
})

const { POST } = await import('@/app/api/images/[id]/outputs/[output-id]/export/route')

const images = path.join(root, 'images')
const imageBytes = Buffer.from('fake-image-bytes')

interface CardParams {
  mediaType: ImageOutputMediaType
  ext: string
  hasAlpha: boolean
  hasCoverAlpha: boolean
}

interface Card {
  recordId: string
  outputId: string
  file: string
}

function imageRecord(
  params: Card & { mediaType: ImageOutputMediaType; hasAlpha: boolean; hasCoverAlpha: boolean },
): ImageRecord {
  const { recordId, outputId, file, mediaType, hasAlpha, hasCoverAlpha } = params
  const now = '2026-01-01T00:00:00.000Z'

  return {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'mock', title: 'Mock', slug: 'mock' },
    input: {
      presetId: 'mock',
      prompt: 'A cat',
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
        mediaType,
        width: 1024,
        height: 1024,
        bytes: imageBytes.length,
        favorite: false,
        seed: null,
        hasAlpha,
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
    edits: hasCoverAlpha
      ? { count: 1, coverId: outputId, hasAlpha: true }
      : { count: 0, coverId: outputId, hasAlpha: false },
  }
}

async function createCard(params: CardParams): Promise<Card> {
  const { mediaType, ext, hasAlpha, hasCoverAlpha } = params
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = `${recordId}-0.${ext}`
  const card = { recordId, outputId, file }

  await writeFile(
    path.join(images, `${recordId}.json`),
    JSON.stringify(imageRecord({ ...card, mediaType, hasAlpha, hasCoverAlpha })),
  )

  await writeFile(path.join(images, file), imageBytes)

  return card
}

const exportRequest = (body: unknown): Request => {
  return new Request('http://127.0.0.1:3000/api/images/export', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
    },
    body: JSON.stringify(body),
  })
}

const context = (card: Card) => {
  return { params: Promise.resolve({ id: card.recordId, 'output-id': card.outputId }) }
}

beforeAll(async () => {
  await mkdir(images, { recursive: true })
})

describe('alpha export', () => {
  beforeEach(() => {
    session.required = true
    session.desktop = true
  })

  it('refuses JPEG when the output has alpha', async () => {
    const card = await createCard({
      mediaType: 'image/png',
      ext: 'png',
      hasAlpha: true,
      hasCoverAlpha: false,
    })

    const target = path.join(root, 'alpha.jpg')

    rememberExportPath(target)
    const response = await POST(exportRequest({ path: target }), context(card))
    const body = (await response.json()) as { error: string }

    expect(response.status).toBe(400)
    expect(body.error).toContain('transparency')
    expect(body.error).toContain('JPEG')
  })

  it('refuses JPEG when the cover has alpha', async () => {
    const card = await createCard({
      mediaType: 'image/jpeg',
      ext: 'jpg',
      hasAlpha: false,
      hasCoverAlpha: true,
    })

    const target = path.join(root, 'cover.jpg')

    rememberExportPath(target)
    const response = await POST(exportRequest({ path: target }), context(card))

    expect(response.status).toBe(400)
  })

  it('allows PNG with alpha', async () => {
    const card = await createCard({
      mediaType: 'image/png',
      ext: 'png',
      hasAlpha: true,
      hasCoverAlpha: false,
    })

    const target = path.join(root, 'alpha.png')

    rememberExportPath(target)
    const response = await POST(exportRequest({ path: target }), context(card))

    expect(response.status).toBe(201)
  })

  it('allows WebP with alpha', async () => {
    const card = await createCard({
      mediaType: 'image/webp',
      ext: 'webp',
      hasAlpha: true,
      hasCoverAlpha: false,
    })

    const target = path.join(root, 'alpha.webp')

    rememberExportPath(target)
    const response = await POST(exportRequest({ path: target }), context(card))

    expect(response.status).toBe(201)
  })
})
