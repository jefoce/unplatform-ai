import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import type * as ToolsRoute from '@/app/api/tools/route'

const ROOT = path.join(os.tmpdir(), `tools-ffmpeg-gate-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

let listRoute: typeof ToolsRoute

function request(method: string, url: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function toolFiles(): Promise<string[]> {
  return fs.readdir(path.join(ROOT, 'tools')).catch(() => {
    return []
  })
}

beforeAll(async () => {
  const bin = path.join(ROOT, 'ffmpeg-stub')

  await fs.mkdir(ROOT, { recursive: true })
  await fs.writeFile(bin, '#!/usr/bin/env node\nprocess.exit(0)\n', { mode: 0o755 })

  vi.resetModules()
  vi.stubEnv('FFMPEG_PATH', bin)

  listRoute = await import('@/app/api/tools/route')
})

afterAll(async () => {
  vi.unstubAllEnvs()
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('video tool ffmpeg gate', () => {
  it.skipIf(process.platform === 'win32')(
    'rejects an upload video tool with 409 and creates no record',
    async () => {
      const response = await listRoute.POST(
        request('POST', 'http://127.0.0.1:3000/api/tools', {
          role: 'remove_background_video',
          engine: 'builtin',
          source: { uploadId: randomUUID() },
          fromVersionId: null,
          inputs: { modelId: 'u2net', edge: 'soft' },
        }),
      )

      expect(response.status).toBe(409)

      const payload: unknown = await response.json()

      expect(z.object({ error: z.string() }).parse(payload).error).toBe(
        'Video tools need an updated ffmpeg',
      )

      expect(await toolFiles()).toEqual([])
    },
  )
})
