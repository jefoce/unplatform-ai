/* eslint-disable max-lines, max-lines-per-function -- clipboard route cases share one storage fixture */

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { ClipboardPreparedSchema } from '../src/core/clipboard'
import { downloadBase } from '../src/core/media/file-names'
import { imageRecord } from './helpers/image-record'
import { storedRecord } from './helpers/stored-record'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-clipboard-'))

process.env.STORAGE_ROOT = root

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const { POST: preparePost } = await import('@/app/api/clipboard/prepare/route')
const { GET: pngGet } = await import('@/app/api/clipboard/[copy-id]/png/route')
const { cleanupStale } = await import('@/server/fs/stale-cleanup')
const { sweepInterruptedTemps } = await import('@/server/fs/temp-sweep')
const { saveImage } = await import('@/server/repos/images')
const { saveGeneration } = await import('@/server/repos/generations')

const { EDITS_DIR, IMAGES_DIR, STORAGE_TMP_DIR, VIDEOS_DIR, downloadPaths, ensureDirs } =
  await import('@/server/paths')

const CONTENT_HEADERS = {
  host: '127.0.0.1:3000',
  'content-type': 'application/json',
  'sec-fetch-site': 'same-origin',
}

function prepareRequest(body: unknown): Request {
  return new Request('http://127.0.0.1:3000/api/clipboard/prepare', {
    method: 'POST',
    headers: CONTENT_HEADERS,
    body: JSON.stringify(body),
  })
}

function pngRequest(copyId: string): Request {
  return new Request(`http://127.0.0.1:3000/api/clipboard/${copyId}/png`, {
    method: 'GET',
    headers: { host: '127.0.0.1:3000' },
  })
}

interface ImageFixtureParams {
  id: string
  file: string
  mediaType: 'image/png' | 'image/jpeg' | 'image/webp'
  bytes: Buffer
}

async function saveImageFixture(params: ImageFixtureParams) {
  const { id, file, mediaType, bytes } = params
  const outputId = randomUUID()

  const record = imageRecord({
    id,
    status: 'completed',
    preset: { id: 'gpt-image-2.5-sunburst', title: 'GPT Image 2.5 Sunburst', slug: 'sunburst' },
    input: { prompt: 'sunburst', presetId: 'gpt-image-2.5-sunburst' },
    outputs: [
      {
        id: outputId,
        index: 0,
        status: 'saved',
        file,
        mediaType,
        width: 4,
        height: 4,
        bytes: bytes.length,
        favorite: false,
        seed: null,
      },
    ],
  })

  await fs.writeFile(path.join(IMAGES_DIR, file), bytes)
  await saveImage(record)

  return { record, outputId }
}

async function saveVideoFixture(id: string, bytes: Buffer | null) {
  const record = storedRecord(id, {
    status: 'completed',
    preset: { id: 'seedance-2.0', title: 'Seedance 2.0', slug: 'seedance-2-0' },
  })

  if (bytes !== null) {
    await fs.writeFile(downloadPaths(id).video, bytes)
  }

  await saveGeneration(record)

  return record
}

async function prepare(body: unknown) {
  const response = await preparePost(prepareRequest(body))

  return { response, body: (await response.json()) as Record<string, unknown> }
}

beforeAll(async () => {
  await ensureDirs()
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('clipboard prepare route', () => {
  it('stages a PNG and a Download-named file for a desktop image', async () => {
    const png = await sharp({
      create: { width: 4, height: 4, channels: 4, background: { r: 20, g: 40, b: 200, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const id = randomUUID()

    const fixture = await saveImageFixture({
      id,
      file: 'image-0.png',
      mediaType: 'image/png',
      bytes: png,
    })

    const { response, body } = await prepare({
      kind: 'image',
      recordId: id,
      outputId: fixture.outputId,
      versionId: null,
      hasFileReference: true,
    })

    expect(response.status).toBe(200)

    const prepared = ClipboardPreparedSchema.parse(body)
    const expectedName = `${downloadBase(fixture.record)}.png`

    expect(prepared.kind).toBe('image')
    expect(prepared.name).toBe(expectedName)
    expect(prepared.filePath).not.toBeNull()
    expect(path.basename(prepared.filePath ?? '')).toBe(expectedName)
    expect(path.dirname(prepared.filePath ?? '')).toContain(STORAGE_TMP_DIR)
    expect(await fs.readFile(prepared.filePath ?? '')).toEqual(png)
    expect(prepared.pngPath).toBe(prepared.filePath)
    expect(prepared.pngUrl).toBeNull()
    expect(await fs.readFile(path.join(IMAGES_DIR, 'image-0.png'))).toEqual(png)

    // Another app may edit the pasted file in place. The library must not change with it.
    await fs.writeFile(prepared.filePath ?? '', 'edited elsewhere', { flag: 'r+' })
    expect(await fs.readFile(path.join(IMAGES_DIR, 'image-0.png'))).toEqual(png)
  })

  it('converts a WebP with alpha to PNG for image data and keeps the source extension in the file copy', async () => {
    const webp = await sharp({
      create: { width: 4, height: 4, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0.5 } },
    })
      .webp()
      .toBuffer()

    const id = randomUUID()

    const fixture = await saveImageFixture({
      id,
      file: 'source.webp',
      mediaType: 'image/webp',
      bytes: webp,
    })

    const { response, body } = await prepare({
      kind: 'image',
      recordId: id,
      outputId: fixture.outputId,
      versionId: null,
      hasFileReference: true,
    })

    expect(response.status).toBe(200)

    const prepared = ClipboardPreparedSchema.parse(body)

    expect(prepared.name).toBe(`${downloadBase(fixture.record)}.webp`)
    expect(prepared.filePath).not.toBeNull()
    expect(await fs.readFile(prepared.filePath ?? '')).toEqual(webp)
    expect(prepared.pngPath).not.toBeNull()
    expect(prepared.pngPath).not.toBe(prepared.filePath)

    const meta = await sharp(prepared.pngPath ?? '').metadata()

    expect(meta.format).toBe('png')
    expect(meta.hasAlpha).toBe(true)
  })

  it('prepares only the PNG URL for browser images', async () => {
    const png = await sharp({
      create: { width: 4, height: 4, channels: 4, background: { r: 0, g: 255, b: 0, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const id = randomUUID()

    const fixture = await saveImageFixture({
      id,
      file: 'browser.png',
      mediaType: 'image/png',
      bytes: png,
    })

    const { response, body } = await prepare({
      kind: 'image',
      recordId: id,
      outputId: fixture.outputId,
      versionId: null,
      hasFileReference: false,
    })

    expect(response.status).toBe(200)

    const prepared = ClipboardPreparedSchema.parse(body)

    expect(prepared.filePath).toBeNull()
    expect(prepared.pngPath).not.toBeNull()
    expect(prepared.pngUrl).toMatch(/^\/api\/clipboard\/[0-9a-f-]+\/png$/)

    const copyId = prepared.pngUrl?.split('/')[3] ?? ''

    const pngResponse = await pngGet(pngRequest(copyId), {
      params: Promise.resolve({ 'copy-id': copyId }),
    })

    expect(pngResponse.status).toBe(200)
    expect(pngResponse.headers.get('content-type')).toContain('image/png')
    expect(Buffer.from(await pngResponse.arrayBuffer())).toEqual(png)
  })

  it('stages a file copy for a completed video with the Download name', async () => {
    const id = randomUUID()
    const bytes = Buffer.from('fake mp4 bytes')
    const record = await saveVideoFixture(id, bytes)

    const { response, body } = await prepare({
      kind: 'video',
      recordId: id,
      outputId: null,
      versionId: null,
      hasFileReference: true,
    })

    expect(response.status).toBe(200)

    const prepared = ClipboardPreparedSchema.parse(body)
    const expectedName = `${downloadBase(record)}.mp4`

    expect(prepared.kind).toBe('video')
    expect(prepared.name).toBe(expectedName)
    expect(prepared.filePath).not.toBeNull()
    expect(path.basename(prepared.filePath ?? '')).toBe(expectedName)
    expect(await fs.readFile(prepared.filePath ?? '')).toEqual(bytes)
    expect(prepared.pngPath).toBeNull()
    expect(prepared.pngUrl).toBeNull()
  })

  it('stages the requested completed edit version', async () => {
    const png = await sharp({
      create: { width: 4, height: 4, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const id = randomUUID()

    const fixture = await saveImageFixture({
      id,
      file: 'image-0.png',
      mediaType: 'image/png',
      bytes: png,
    })

    const versionId = randomUUID()
    const versionFile = `${versionId}.png`
    const dir = path.join(EDITS_DIR, id)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, versionFile), png)

    await fs.writeFile(
      path.join(dir, 'stack.json'),
      JSON.stringify({
        recordId: id,
        coverId: versionId,
        versions: [
          {
            id: versionId,
            parentId: null,
            toolId: 'upscale',
            file: `edits/${id}/${versionFile}`,
            width: 4,
            height: 4,
            hasAlpha: false,
            label: 'Upscale 2x',
            createdAt: '2026-01-01T00:00:00.000Z',
            status: 'completed',
          },
        ],
      }),
    )

    const { response, body } = await prepare({
      kind: 'image',
      recordId: id,
      outputId: null,
      versionId,
      hasFileReference: true,
    })

    expect(response.status).toBe(200)

    const prepared = ClipboardPreparedSchema.parse(body)

    expect(prepared.name).toBe(`${downloadBase(fixture.record)}.png`)
    expect(prepared.filePath).not.toBeNull()
    expect(await fs.readFile(prepared.filePath ?? '')).toEqual(png)
  })

  it('fails with a clear reason when the video source is missing', async () => {
    const id = randomUUID()

    await saveVideoFixture(id, null)

    const { response, body } = await prepare({
      kind: 'video',
      recordId: id,
      outputId: null,
      versionId: null,
      hasFileReference: true,
    })

    expect(response.status).toBe(404)
    expect(String(body.error)).toContain('Video')
  })

  it('rejects invalid bodies with zod details', async () => {
    const response = await preparePost(
      prepareRequest({ kind: 'audio', recordId: 'bad', outputId: null, versionId: null }),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: expect.any(String) })
  })

  it('keeps fresh temp copies through sweeps and reaps stale ones without touching the source', async () => {
    const id = randomUUID()
    const bytes = Buffer.from('sweep video bytes')

    await saveVideoFixture(id, bytes)

    const { response, body } = await prepare({
      kind: 'video',
      recordId: id,
      outputId: null,
      versionId: null,
      hasFileReference: true,
    })

    expect(response.status).toBe(200)

    const prepared = ClipboardPreparedSchema.parse(body)
    const copyDir = path.dirname(prepared.filePath ?? '')

    expect(copyDir.startsWith(path.join(STORAGE_TMP_DIR, 'clipboard-'))).toBe(true)

    await sweepInterruptedTemps()
    await cleanupStale()

    expect(await fs.stat(prepared.filePath ?? '')).toBeTruthy()
    expect(await fs.stat(downloadPaths(id).video)).toBeTruthy()

    const old = new Date(Date.now() - 3_600_000 - 60_000)

    await fs.utimes(copyDir, old, old)
    await cleanupStale()

    await expect(fs.stat(copyDir)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await fs.readFile(downloadPaths(id).video)).toEqual(bytes)
    expect(await fs.readdir(VIDEOS_DIR)).toContain(path.basename(downloadPaths(id).video))
  })
})
