import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { findBuiltFfmpeg } from './helpers/built-ffmpeg'

const state = vi.hoisted(() => {
  return { sourcePath: '' }
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

vi.mock('@/server/fs/media-ref', () => {
  return {
    resolveMediaRef: async (segments: string[]) => {
      return {
        absolutePath: state.sourcePath,
        kind: 'image' as const,
        ref: segments.join('/'),
      }
    },
  }
})

const builtFfmpeg = findBuiltFfmpeg()

if (!isNil(builtFfmpeg)) {
  vi.stubEnv('FFMPEG_PATH', builtFfmpeg)
}

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), 'media-route-heic-'))
const MEDIA = path.join(process.cwd(), 'tests', 'fixtures', 'media')
const P3 = path.join(MEDIA, 'sample-heic-p3.heic')
const SOURCE = path.join(ROOT, 'photo.heic')

const { GET } = await import('@/app/api/media/[...ref]/route')
const { THUMBS_DIR } = await import('@/server/paths')
const { removeThumbsForRefs } = await import('@/server/media/thumb-cleanup')

const PREVIEW_REF = 'folders/demo/photo.heic'

function mediaRequest(): Request {
  return new Request('http://127.0.0.1:3000/api/media/folders/demo/photo.heic', {
    headers: { host: '127.0.0.1:3000' },
  })
}

const context = {
  params: Promise.resolve({ ref: ['folders', 'demo', 'photo.heic'] }),
}

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(ROOT, { recursive: true })
  await removeThumbsForRefs([PREVIEW_REF])
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe.skipIf(isNil(builtFfmpeg))('GET /api/media folder HEIC', () => {
  it('serves a converted JPEG instead of the raw HEIC file', async () => {
    await fs.copyFile(P3, SOURCE)
    state.sourcePath = SOURCE

    const response = await GET(mediaRequest(), context)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/jpeg')

    const bytes = Buffer.from(await response.arrayBuffer())
    const meta = await sharp(bytes).metadata()

    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(1600)
    expect(meta.height).toBe(1200)
  })

  it('reuses the cached JPEG while the source is unchanged', async () => {
    await fs.copyFile(P3, SOURCE)
    const fixed = new Date(1_700_000_000_000)

    await fs.utimes(SOURCE, fixed, fixed)
    state.sourcePath = SOURCE

    const first = await GET(mediaRequest(), context)
    const firstBytes = Buffer.from(await first.arrayBuffer())

    expect(first.status).toBe(200)

    const names = await fs.readdir(THUMBS_DIR)

    const match = names.find((name) => {
      return name.endsWith('.jpg')
    })

    expect(match).toBeDefined()

    if (isNil(match)) {
      return
    }

    const cachePath = path.join(THUMBS_DIR, match)
    const before = await fs.stat(cachePath)
    const original = await fs.readFile(P3)

    await fs.writeFile(SOURCE, original.subarray(0, 200))
    await fs.utimes(SOURCE, fixed, fixed)

    const second = await GET(mediaRequest(), context)
    const secondBytes = Buffer.from(await second.arrayBuffer())
    const after = await fs.stat(cachePath)

    expect(second.status).toBe(200)
    expect(secondBytes.equals(firstBytes)).toBe(true)
    expect(after.mtimeMs).toBe(before.mtimeMs)
  })

  it('returns an error instead of the raw HEIC when the photo cannot be read', async () => {
    const broken = path.join(ROOT, 'broken.heic')
    const bytes = await fs.readFile(P3)

    await fs.writeFile(broken, bytes.subarray(0, 12_000))
    state.sourcePath = broken

    const response = await GET(mediaRequest(), context)

    expect(response.status).toBe(400)
    expect(response.headers.get('content-type')).not.toContain('image/heic')
    expect(response.headers.get('content-type')).not.toContain('image/heif')
  })
})
