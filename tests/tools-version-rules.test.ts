import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as ToolsRoute from '@/app/api/tools/route'

import { createThreeVersionStack } from './helpers/edit-version-fixtures'

const ROOT = path.join(os.tmpdir(), `tools-version-rules-${process.pid}-${Date.now()}`)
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

function request(url: string, body: unknown): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

function upscaleBody(recordId: string, fromVersionId: string): unknown {
  return {
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId },
    fromVersionId,
    inputs: { scale: 2 },
  }
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })
  listRoute = await import('@/app/api/tools/route')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('tool version rules', () => {
  it('refuses upscale on a version that is already upscaled', async () => {
    const stack = await createThreeVersionStack(ROOT)
    const body = upscaleBody(stack.card.recordId, stack.upscaled.id)

    const response = await listRoute.POST(request('http://127.0.0.1:3000/api/tools', body))

    expect(response.status).toBe(409)
    expect((await response.json()).error).toBe('Already upscaled')
  })

  it('refuses blur on a version whose background is removed', async () => {
    const stack = await createThreeVersionStack(ROOT)

    const body = {
      role: 'blur_background',
      engine: 'builtin',
      source: { recordKind: 'image', recordId: stack.card.recordId },
      fromVersionId: stack.removed.id,
      inputs: { strength: 50 },
    }

    const response = await listRoute.POST(request('http://127.0.0.1:3000/api/tools', body))

    expect(response.status).toBe(409)
    expect((await response.json()).error).toBe('Background already removed')
  })
})
