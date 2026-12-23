// @vitest-environment node
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as GenerationsRoute from '@/app/api/generations/route'

const ROOT = path.join(os.tmpdir(), `cf-generations-route-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

let route: typeof GenerationsRoute

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })
  route = await import('@/app/api/generations/route')
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

function post(body: unknown): Request {
  return new Request('http://127.0.0.1:3000/api/generations', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
    },
    body: JSON.stringify(body),
  })
}

describe('POST /api/generations validation', () => {
  it('rejects a missing preset id', async () => {
    const response = await route.POST(post({ prompt: 'A cat' }))

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'Invalid request' })
  })

  it('rejects an unknown preset id', async () => {
    const response = await route.POST(post({ presetId: 'missing-preset' }))

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Unknown model' })
  })
})
