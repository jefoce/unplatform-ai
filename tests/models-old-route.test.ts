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

const ROOT = path.join(os.tmpdir(), `old-models-route-${process.pid}-${Date.now()}`)
const previous = process.env.UNPLATFORM_MODELS_DIR

process.env.UNPLATFORM_MODELS_DIR = ROOT

let route: {
  GET: (request: Request) => Promise<Response>
  DELETE: (request: Request) => Promise<Response>
}

beforeAll(async () => {
  route = await import('@/app/api/models/old/route')
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(ROOT, { recursive: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (isNil(previous)) {
    delete process.env.UNPLATFORM_MODELS_DIR
  } else {
    process.env.UNPLATFORM_MODELS_DIR = previous
  }
})

function addRequest(method: string, body?: unknown): Request {
  return new Request('http://127.0.0.1:3000/api/models/old', {
    method,
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
    },
    body: isNil(body) ? undefined : JSON.stringify(body),
  })
}

describe('/api/models/old', () => {
  it('lists old model folders', async () => {
    await fs.mkdir(path.join(ROOT, 'rmbg-1.4'), { recursive: true })
    await fs.writeFile(path.join(ROOT, 'rmbg-1.4', 'model.onnx'), 'abcd')

    const response = await route.GET(addRequest('GET'))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual([{ id: 'rmbg-1.4', bytes: 4 }])
  })

  it('removes one old folder on request', async () => {
    await fs.mkdir(path.join(ROOT, 'rmbg-1.4'), { recursive: true })
    await fs.writeFile(path.join(ROOT, 'rmbg-1.4', 'model.onnx'), 'abcd')

    const response = await route.DELETE(addRequest('DELETE', { id: 'rmbg-1.4' }))

    expect(response.status).toBe(204)
    await expect(fs.stat(path.join(ROOT, 'rmbg-1.4'))).rejects.toThrow()
  })

  it('rejects a body without an id', async () => {
    const response = await route.DELETE(addRequest('DELETE', {}))

    expect(response.status).toBe(400)
  })
})
