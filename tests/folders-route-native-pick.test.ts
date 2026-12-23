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
const HOME_DIR = path.join(ROOT, 'home')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_HOME = process.env.HOME
const PREVIOUS_USERPROFILE = process.env.USERPROFILE

process.env.STORAGE_ROOT = ROOT

let route: { POST: (request: Request) => Promise<Response> }
let rememberNativePick: (target: string) => void

function restoreEnv(name: string, value: string | undefined): void {
  if (isNil(value)) {
    delete process.env[name]
  } else {
    process.env[name] = value
  }
}

function outsideLimitFolder(): string {
  if (process.platform === 'win32') {
    return path.join(path.parse(os.homedir()).root, 'Windows')
  }

  return '/etc'
}

beforeAll(async () => {
  await fs.mkdir(HOME_DIR, { recursive: true })
  process.env.HOME = HOME_DIR
  process.env.USERPROFILE = HOME_DIR
  route = await import('@/app/api/folders/route')

  const picks = await import('@/server/services/native-picks')

  rememberNativePick = picks.rememberNativePick
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(HOME_DIR, { recursive: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  restoreEnv('STORAGE_ROOT', PREVIOUS_ROOT)
  restoreEnv('HOME', PREVIOUS_HOME)
  restoreEnv('USERPROFILE', PREVIOUS_USERPROFILE)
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

describe('POST /api/folders browse limit', () => {
  it('adds a folder in the home folder', async () => {
    const folder = path.join(HOME_DIR, 'photos')

    await fs.mkdir(folder, { recursive: true })

    const response = await route.POST(addRequest(folder))
    const body = (await response.json()) as { path: string }

    expect(response.status).toBe(201)
    expect(body.path).toBe(await fs.realpath(folder))
  })

  it('refuses /etc', async () => {
    if (process.platform === 'win32') {
      return
    }

    const response = await route.POST(addRequest('/etc'))

    expect(response.status).toBe(403)
  })

  it('refuses a symlink in home that points to /etc', async () => {
    if (process.platform === 'win32') {
      return
    }

    const link = path.join(HOME_DIR, 'link-to-etc')

    await fs.symlink('/etc', link)

    const response = await route.POST(addRequest(link))

    expect(response.status).toBe(403)
  })

  it('refuses a folder outside the browse limit without a native pick', async () => {
    const response = await route.POST(addRequest(outsideLimitFolder()))

    expect(response.status).toBe(403)
  })

  it('connects a folder from a native pick outside the browse limit', async () => {
    const folder = outsideLimitFolder()

    rememberNativePick(folder)

    const response = await route.POST(addRequest(folder))
    const body = (await response.json()) as { path: string }

    expect(response.status).toBe(201)
    expect(body.path).toBe(await fs.realpath(folder))
  })
})
