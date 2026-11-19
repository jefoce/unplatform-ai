import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const root = await mkdtemp(path.join(os.tmpdir(), 'upai-edit-alpha-'))

process.env.STORAGE_ROOT = root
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

const recordId = randomUUID()
const versionId = randomUUID()
const width = 8
const height = 4
const versionFile = `edits/${recordId}/${versionId}.png`
const maskFile = `edits/${recordId}/${versionId}-mask-0.png`
const versionPath = path.join(root, versionFile)
const maskPath = path.join(root, maskFile)

interface AlphaRouteContext {
  params: Promise<{ 'record-id': string; 'version-id': string }>
}

let POST: (request: Request, context: AlphaRouteContext) => Promise<Response>

beforeAll(async () => {
  await mkdir(path.dirname(versionPath), { recursive: true })

  const rgb = Buffer.alloc(width * height * 3, 120)

  const source = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer()

  const mask = Buffer.from(
    Array.from({ length: width * height }, (_, index) => {
      return Math.round((index % width) * (255 / (width - 1)))
    }),
  )

  const maskPng = await sharp(mask, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer()

  await writeFile(versionPath, source)
  await writeFile(maskPath, maskPng)

  await writeFile(
    path.join(root, 'edits', recordId, 'stack.json'),
    JSON.stringify({
      recordId,
      coverId: versionId,
      versions: [
        {
          id: versionId,
          parentId: null,
          toolId: randomUUID(),
          file: versionFile,
          width,
          height,
          hasAlpha: true,
          masks: [maskFile],
          label: 'Remove background',
          createdAt: '2026-01-01T00:00:00.000Z',
          status: 'completed',
        },
      ],
    }),
  )

  POST = (await import('@/app/api/edits/[record-id]/versions/[version-id]/alpha/route')).POST
})

function request(body: unknown): Request {
  return new Request(`http://127.0.0.1:3000/api/edits/${recordId}/versions/${versionId}/alpha`, {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
    },
    body: JSON.stringify(body),
  })
}

function context() {
  return {
    params: Promise.resolve({ 'record-id': recordId, 'version-id': versionId }),
  }
}

async function alphaOf(): Promise<number[]> {
  const raw = await sharp(await readFile(versionPath))
    .ensureAlpha()
    .raw()
    .toBuffer()

  const values: number[] = []

  for (let index = 3; index < raw.length; index += 4) {
    values.push(raw[index] ?? 0)
  }

  return values
}

describe('POST /api/edits/[record-id]/versions/[version-id]/alpha', () => {
  it('recomposes a hard edge from the stored mask', async () => {
    const response = await POST(request({ edge: 'hard' }), context())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ file: versionFile, edge: 'hard' })

    const alpha = await alphaOf()
    const allowed = new Set([0, 255])

    expect(
      alpha.every((value) => {
        return allowed.has(value)
      }),
    ).toBe(true)
  })

  it('keeps fractional alpha for the soft edge', async () => {
    const response = await POST(request({ edge: 'soft' }), context())

    expect(response.status).toBe(200)

    const alpha = await alphaOf()

    expect(
      alpha.some((value) => {
        return value > 0 && value < 255
      }),
    ).toBe(true)
  })

  it('rejects an unknown edge', async () => {
    const response = await POST(request({ edge: 'wide' }), context())

    expect(response.status).toBe(400)
  })
})
