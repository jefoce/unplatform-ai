import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as ToolsRoute from '@/app/api/tools/route'
import { TOOL_ENCODER_LIMIT_REASON, TOOL_PIXEL_LIMIT_REASON } from '@/core/edits/tool-availability'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { saveEditStack } from '@/server/repos/edit-stacks'

import { createCard, createThreeVersionStack } from './helpers/edit-version-fixtures'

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

function upscaleBody(recordId: string, fromVersionId: string, scale = 2): unknown {
  return {
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId },
    fromVersionId,
    inputs: { scale },
  }
}

function versionOf(side: number, height = 100): EditVersion {
  const id = randomUUID()

  return {
    id,
    parentId: null,
    toolId: 'original',
    file: `edits/record/${id}.png`,
    width: side,
    height,
    hasAlpha: false,
    label: 'Original',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}

async function saveSingleVersionStack(
  side: number,
  height = 100,
): Promise<{ recordId: string; versionId: string }> {
  const card = await createCard({ root: ROOT, width: 10, height: 10 })
  const version = versionOf(side, height)
  const stack: EditStack = { recordId: card.recordId, coverId: version.id, versions: [version] }

  await saveEditStack(stack)

  return { recordId: card.recordId, versionId: version.id }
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
  it('allows upscale on a version that is already upscaled', async () => {
    const stack = await createThreeVersionStack(ROOT)
    const body = upscaleBody(stack.card.recordId, stack.upscaled.id)

    const response = await listRoute.POST(request('http://127.0.0.1:3000/api/tools', body))

    expect(response.status).toBe(201)
  })

  it('allows blur on a version whose background is removed', async () => {
    const stack = await createThreeVersionStack(ROOT)

    const body = {
      role: 'blur_background',
      engine: 'builtin',
      source: { recordKind: 'image', recordId: stack.card.recordId },
      fromVersionId: stack.removed.id,
      inputs: { strength: 50 },
    }

    const response = await listRoute.POST(request('http://127.0.0.1:3000/api/tools', body))

    expect(response.status).toBe(201)
  })

  it('refuses upscale above the encoder side limit', async () => {
    const stack = await saveSingleVersionStack(40000)
    const body = upscaleBody(stack.recordId, stack.versionId)

    const response = await listRoute.POST(request('http://127.0.0.1:3000/api/tools', body))

    expect(response.status).toBe(409)
    expect((await response.json()).error).toBe(TOOL_ENCODER_LIMIT_REASON)
  })

  it('refuses an upscale whose pixel result is too large', async () => {
    const stack = await saveSingleVersionStack(16384, 4096)
    const body = upscaleBody(stack.recordId, stack.versionId, 4)

    const response = await listRoute.POST(request('http://127.0.0.1:3000/api/tools', body))

    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe(TOOL_PIXEL_LIMIT_REASON)
  })

  it('allows a 2x result at the pixel cap', async () => {
    const stack = await saveSingleVersionStack(16384, 4096)
    const body = upscaleBody(stack.recordId, stack.versionId, 2)

    const response = await listRoute.POST(request('http://127.0.0.1:3000/api/tools', body))

    expect(response.status).toBe(201)
  })
})
