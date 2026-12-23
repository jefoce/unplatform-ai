import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const TOKEN = 'c'.repeat(64)
const PARENT_SECRET = 'd'.repeat(64)
const FIXTURE = fileURLToPath(new URL('./fixtures/media/sample.png', import.meta.url))

interface RouteModule {
  POST: (request: Request) => Promise<Response>
}

const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_TOKEN = process.env.APP_TOKEN
const PREVIOUS_SESSION_FILE = process.env.APP_TOKEN_FILE

const ROOT = path.join(os.tmpdir(), `native-picks-flow-${process.pid}-${Date.now()}`)

let picksRoute: RouteModule
let linkRoute: RouteModule
let foldersRoute: RouteModule

function request(route: string, body: unknown, parentSecret?: string): Request {
  const headers: Record<string, string> = {
    host: '127.0.0.1:3000',
    cookie: `upai_session=${TOKEN}`,
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
  }

  if (!isNil(parentSecret)) {
    headers['x-unplatform-ai-parent'] = parentSecret
  }

  return new Request(`http://127.0.0.1:3000${route}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

function resetIndexes(): void {
  const host = globalThis as Record<string, unknown>
  const uploads = path.join(ROOT, 'uploads')

  delete host.__upai_uploadIndex
  delete host.__upai_uploadPathHashes
  delete host[`__upai_uploadSizes:${uploads}`]
}

async function writeFixture(target: string): Promise<string> {
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.copyFile(FIXTURE, target)

  return fs.realpath(target)
}

function outsideLimitFolder(): string {
  if (process.platform === 'win32') {
    return path.join(path.parse(os.homedir()).root, 'Windows')
  }

  return '/etc'
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  process.env.APP_TOKEN = ''
  process.env.APP_TOKEN_FILE = path.join(ROOT, 'session.json')

  await fs.mkdir(ROOT, { recursive: true })

  await fs.writeFile(
    process.env.APP_TOKEN_FILE,
    JSON.stringify({ token: TOKEN, parentSecret: PARENT_SECRET, bootNonce: 'test' }),
    { mode: 0o600 },
  )

  resetIndexes()

  const paths = await import('@/server/paths')

  await paths.ensureDirs()

  picksRoute = await import('@/app/api/system/native-picks/route')
  linkRoute = await import('@/app/api/uploads/link/route')
  foldersRoute = await import('@/app/api/folders/route')
})

beforeEach(() => {
  resetIndexes()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (isNil(PREVIOUS_ROOT)) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }

  if (isNil(PREVIOUS_TOKEN)) {
    delete process.env.APP_TOKEN
  } else {
    process.env.APP_TOKEN = PREVIOUS_TOKEN
  }

  if (isNil(PREVIOUS_SESSION_FILE)) {
    delete process.env.APP_TOKEN_FILE
  } else {
    process.env.APP_TOKEN_FILE = PREVIOUS_SESSION_FILE
  }
})

describe('POST /api/system/native-picks', () => {
  it('registers a file and a folder so the link and folder routes accept them', async () => {
    const folder = path.join(ROOT, 'media')
    const outside = outsideLimitFolder()
    const file = await writeFixture(path.join(ROOT, 'loose', 'picked.png'))

    await fs.mkdir(folder, { recursive: true })

    const registered = await picksRoute.POST(
      request('/api/system/native-picks', { paths: [file, folder, outside] }, PARENT_SECRET),
    )

    expect(registered.status).toBe(204)

    const linked = await linkRoute.POST(request('/api/uploads/link', { absPath: file }))
    const upload = (await linked.json()) as { source: string; originalName: string; target: string }

    expect(linked.status).toBe(201)
    expect(upload.source).toBe('link')
    expect(upload.originalName).toBe('picked.png')
    expect(upload.target).toBe(file)

    const added = await foldersRoute.POST(request('/api/folders', { path: folder }))
    const item = (await added.json()) as { name: string; path: string }

    expect(added.status).toBe(201)
    expect(item.name).toBe('media')
    expect(item.path).toBe(await fs.realpath(folder))

    const secondLink = await linkRoute.POST(request('/api/uploads/link', { absPath: file }))

    expect(secondLink.status).toBe(403)

    const addedOutside = await foldersRoute.POST(request('/api/folders', { path: outside }))

    expect(addedOutside.status).toBe(201)

    const secondOutside = await foldersRoute.POST(request('/api/folders', { path: outside }))

    expect(secondOutside.status).toBe(403)
  })

  it('refuses a registration without the parent secret and leaves the path unlinked', async () => {
    const file = await writeFixture(path.join(ROOT, 'unregistered', 'picked.png'))

    const registered = await picksRoute.POST(request('/api/system/native-picks', { paths: [file] }))

    expect(registered.status).toBe(403)

    const linked = await linkRoute.POST(request('/api/uploads/link', { absPath: file }))

    expect(linked.status).toBe(403)
  })
})
