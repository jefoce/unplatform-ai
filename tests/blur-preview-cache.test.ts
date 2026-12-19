import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { runBlurPreview } from '@/server/tools/blur-background/run'

const { resolveToolSource } = vi.hoisted(() => {
  return { resolveToolSource: vi.fn() }
})

const { encodeResult } = vi.hoisted(() => {
  return {
    encodeResult: vi.fn(async ({ width, height }: { width: number; height: number }) => {
      return { data: Buffer.alloc(width * height * 4) }
    }),
  }
})

vi.mock('@/server/tools/source', () => {
  return { resolveToolSource }
})

vi.mock('@/server/tools/clean-up/compose', () => {
  return { encodeResult }
})

const roots: string[] = []

beforeEach(() => {
  process.env.BLUR_MOCK = '1'
})

afterEach(async () => {
  delete process.env.BLUR_MOCK
  resolveToolSource.mockReset()

  for (const root of roots.splice(0)) {
    await fs.rm(root, { recursive: true, force: true })
  }
})

describe('blur preview cache', () => {
  it('decodes the source once when only the strength changes', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'blur-preview-'))
    const file = path.join(root, 'source.png')

    roots.push(root)

    await sharp({ create: { width: 16, height: 16, channels: 4, background: '#808080' } })
      .png()
      .toFile(file)

    resolveToolSource.mockResolvedValue({
      recordId: 'record-1',
      file,
      ref: 'images/source.png',
      width: 16,
      height: 16,
      hasAlpha: true,
      parentVersionId: null,
    })

    const request = { recordId: 'record-1', versionId: 'version-1', maxSide: 8 }

    await runBlurPreview({ request: { ...request, strength: 10 } })
    await runBlurPreview({ request: { ...request, strength: 90 } })

    expect(resolveToolSource).toHaveBeenCalledTimes(1)
  })

  it('encodes an identical request once', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'blur-preview-'))
    const file = path.join(root, 'source.png')

    roots.push(root)

    await sharp({ create: { width: 16, height: 16, channels: 4, background: '#808080' } })
      .png()
      .toFile(file)

    resolveToolSource.mockResolvedValue({
      recordId: 'record-2',
      file,
      ref: 'images/source.png',
      width: 16,
      height: 16,
      hasAlpha: true,
      parentVersionId: null,
    })

    const request = { recordId: 'record-2', versionId: 'version-2', strength: 40, maxSide: 8 }

    encodeResult.mockClear()

    const first = await runBlurPreview({ request })
    const second = await runBlurPreview({ request })

    // The first paint encodes the blurred image and its depth map. The repeat reuses both.
    expect(encodeResult).toHaveBeenCalledTimes(2)
    expect(second.image).toBe(first.image)
  })

  it('leaves the source and the engine untouched when the preview is cancelled', async () => {
    const controller = new AbortController()

    controller.abort()

    const request = { recordId: 'record-1', versionId: 'version-1', maxSide: 8 }

    await expect(
      runBlurPreview({
        request: { ...request, strength: 10 },
        signal: controller.signal,
      }),
    ).rejects.toBeDefined()

    expect(resolveToolSource).not.toHaveBeenCalled()
  })
})

describe('blur preview upload source', () => {
  it('resolves an upload source through the upload id', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'blur-preview-'))
    const file = path.join(root, 'source.png')

    roots.push(root)

    await sharp({ create: { width: 16, height: 16, channels: 4, background: '#808080' } })
      .png()
      .toFile(file)

    resolveToolSource.mockResolvedValue({
      recordId: '',
      file,
      ref: 'uploads/source.png',
      width: 16,
      height: 16,
      hasAlpha: true,
      parentVersionId: null,
    })

    await runBlurPreview({
      request: { uploadId: 'upload-preview-one', strength: 40, maxSide: 8 },
    })

    expect(resolveToolSource).toHaveBeenCalledWith({
      record: { source: { uploadId: 'upload-preview-one' } },
      fromVersionId: null,
      kind: 'image',
      action: 'Blur preview',
    })
  })
})
