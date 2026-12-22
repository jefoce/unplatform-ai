import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const ROOT = path.join(os.tmpdir(), `folders-route-pick-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let route: { POST: (request: Request) => Promise<Response> }
let rememberNativePick: (target: string) => void

beforeAll(async () => {
  route = await import('@/app/api/folders/route')

  const picks = await import('@/server/services/native-picks')

  rememberNativePick = picks.rememberNativePick
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(ROOT, { recursive: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (isNil(PREVIOUS_ROOT)) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }
})

function addRequest(folderPath: string): Request {
  return new Request('http://127.0.0.1:3000/api/folders', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ path: folderPath }),
  })
}

describe('POST /api/folders native pick', () => {
  it('refuses a folder without a native pick', async () => {
    const folder = path.join(ROOT, 'plain')

    await fs.mkdir(folder)

    const response = await route.POST(addRequest(folder))

    expect(response.status).toBe(403)
  })

  it('connects a folder the native dialog returned', async () => {
    const folder = path.join(ROOT, 'picked')

    await fs.mkdir(folder)
    rememberNativePick(folder)

    const response = await route.POST(addRequest(folder))
    const body = (await response.json()) as { path: string }

    expect(response.status).toBe(201)
    expect(body.path).toBe(await fs.realpath(folder))
  })
})
