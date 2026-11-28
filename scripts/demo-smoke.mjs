#!/usr/bin/env node
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const NEXT_BIN = path.join(ROOT, 'node_modules', '.bin', 'next')
const SESSION_TOKEN = 'demo-smoke'
const BOOT_TIMEOUT_MS = 180_000
const JOB_TIMEOUT_MS = 30_000
const POLL_MS = 250

/**
 * A free loopback port so two runs never collide.
 */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()

    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()

      server.close(() => resolve(address.port))
    })
  })
}

/**
 * Writes the fetch guard. Any non-loopback request throws inside the server.
 */
async function writeOutboundGuard(dir) {
  const source = `
const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])
const realFetch = globalThis.fetch

globalThis.fetch = function demoFetch(input, init) {
  const raw = typeof input === 'string' ? input : input.url
  const url = new URL(raw)

  if ((url.protocol === 'http:' || url.protocol === 'https:') && !localHosts.has(url.hostname)) {
    throw new Error('DEMO outbound blocked: ' + url.origin)
  }

  return realFetch.call(this, input, init)
}
`
  const file = path.join(dir, 'demo-outbound-guard.cjs')

  await fs.writeFile(file, source)

  return file
}

/**
 * Env without any provider key or mock flag, so only DEMO selects the fixtures.
 */
function demoEnv(params) {
  const { port, storageRoot, guardFile } = params
  const env = { ...process.env }

  for (const name of Object.keys(env)) {
    const isProviderKey =
      name.startsWith('OPENROUTER_') || name.startsWith('R2_') || name.startsWith('CUSTOM_ENDPOINT')

    if (isProviderKey || name.endsWith('_MOCK') || name === 'REMOTE_MOCK') {
      delete env[name]
    }
  }

  const nodeOptions = [process.env.NODE_OPTIONS, `--require=${guardFile}`].filter(Boolean).join(' ')

  Object.assign(env, {
    DEMO: '1',
    NEXT_PUBLIC_DEMO: '1',
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
    APP_TOKEN: SESSION_TOKEN,
    STORAGE_ROOT: storageRoot,
    NEXT_TELEMETRY_DISABLED: '1',
    NODE_OPTIONS: nodeOptions,
  })

  return env
}

/**
 * Fetches JSON with the session cookie and fails loud on a bad status.
 */
async function request(params) {
  const { base, cookie, pathname, method = 'GET', body } = params
  const headers = {
    'sec-fetch-site': 'same-origin',
    cookie: `upai_session=${cookie}`,
  }

  if (body !== undefined) {
    headers['content-type'] = 'application/json'
  }

  const response = await fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()

  if (!response.ok) {
    throw new Error(`${method} ${pathname} returned ${response.status}: ${text.slice(0, 300)}`)
  }

  return text === '' ? null : JSON.parse(text)
}

/**
 * Polls one record until its status leaves the active set.
 */
async function waitForRecord(params) {
  const { base, cookie, pathname, isDone, isFailed, timeoutMs } = params
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    const record = await request({ base, cookie, pathname })

    if (isFailed(record)) {
      throw new Error(`${pathname} failed: ${JSON.stringify(record.error ?? record.message)}`)
    }

    if (isDone(record)) {
      return record
    }

    await delay(POLL_MS)
  }

  throw new Error(`${pathname} did not finish in ${timeoutMs} ms`)
}

async function waitForServer(base, child) {
  const deadline = Date.now() + BOOT_TIMEOUT_MS

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`server exited with ${child.exitCode} before it was ready`)
    }

    const response = await fetch(`${base}/api/health`).catch(() => null)

    if (response?.ok) {
      return
    }

    if (response) {
      const body = await response.text()

      throw new Error(`health returned ${response.status}: ${body.slice(0, 300)}`)
    }

    await delay(500)
  }

  throw new Error(`server did not answer /api/health in ${BOOT_TIMEOUT_MS} ms`)
}

/**
 * Opens the session and returns the cookie value.
 */
async function openSession(base) {
  const response = await fetch(`${base}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ token: SESSION_TOKEN }),
  })

  if (!response.ok) {
    throw new Error(`session returned ${response.status}`)
  }

  const cookie = response.headers.get('set-cookie') ?? ''
  const value = cookie.slice(0, cookie.indexOf(';'))
  const token = value.slice(value.indexOf('=') + 1)

  if (token === '') {
    throw new Error('session cookie missing')
  }

  return token
}

async function main() {
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-demo-'))
  const storageRoot = path.join(tmpDir, 'storage')
  const guardFile = await writeOutboundGuard(tmpDir)
  const output = []

  await fs.mkdir(storageRoot, { recursive: true })

  const isBuilt = process.env.DEMO_SMOKE_START === '1'
  const mode = isBuilt ? 'start' : 'dev'
  const child = spawn(process.execPath, [NEXT_BIN, mode, '--port', String(port)], {
    cwd: ROOT,
    env: demoEnv({ port, storageRoot, guardFile }),
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  child.stdout.on('data', (chunk) => output.push(chunk.toString()))
  child.stderr.on('data', (chunk) => output.push(chunk.toString()))

  try {
    await waitForServer(base, child)

    const cookie = await openSession(base)
    const secrets = await request({ base, cookie, pathname: '/api/settings/secrets' })

    for (const [name, status] of Object.entries(secrets.keys)) {
      if (status.set) {
        throw new Error(`demo mode read a real key: ${name}`)
      }
    }

    const catalog = await request({ base, cookie, pathname: '/api/models' })
    const custom = catalog.entries.filter((entry) => {
      return entry.provider === 'custom'
    })
    const instances = new Set(custom.map((entry) => entry.source.instanceId))

    if (instances.size !== 1 || !instances.has('demo-comfy')) {
      throw new Error(`expected one demo ComfyUI row, saw ${[...instances].join(', ')}`)
    }

    const imageEntry = custom.find((entry) => {
      return entry.preset && !('duration' in entry.preset)
    })

    if (!imageEntry) {
      throw new Error('demo catalog has no image model')
    }

    const created = await request({
      base,
      cookie,
      pathname: '/api/images',
      method: 'POST',
      body: {
        presetId: imageEntry.presetId,
        prompt: 'Demo smoke image',
        count: 1,
        aspectRatio: imageEntry.preset.defaultAspectRatio,
        resolution: imageEntry.preset.defaultResolution,
        quality: imageEntry.preset.defaultQuality,
        background: imageEntry.preset.defaultBackground,
        references: [],
        seed: 1,
      },
    })
    const image = await waitForRecord({
      base,
      cookie,
      pathname: `/api/images/${created.id}`,
      isDone: (record) => record.status === 'completed',
      isFailed: (record) => record.status === 'failed' || record.status === 'cancelled',
      timeoutMs: JOB_TIMEOUT_MS,
    })
    const imageFile = image.outputs[0]?.file

    if (!imageFile) {
      throw new Error('demo image has no saved output')
    }

    const createdTool = await request({
      base,
      cookie,
      pathname: '/api/tools',
      method: 'POST',
      body: {
        role: 'upscale',
        engine: 'builtin',
        source: { recordKind: 'image', recordId: image.id },
        fromVersionId: null,
        inputs: { scale: 2 },
      },
    })
    const tool = await waitForRecord({
      base,
      cookie,
      pathname: `/api/tools/${createdTool.id}`,
      isDone: (record) => record.status === 'completed',
      isFailed: (record) => record.status === 'failed' || record.status === 'cancelled',
      timeoutMs: JOB_TIMEOUT_MS,
    })
    const toolFile = tool.outputs[0]?.file

    if (!toolFile) {
      throw new Error('demo tool has no saved output')
    }

    const imagePath = path.join(storageRoot, 'images', imageFile)
    const toolPath = path.isAbsolute(toolFile) ? toolFile : path.join(storageRoot, toolFile)

    await fs.access(imagePath)
    await fs.access(toolPath)

    const media = await fetch(`${base}/api/media/images/${encodeURIComponent(imageFile)}`, {
      headers: { cookie: `upai_session=${cookie}` },
    })
    const mediaBytes = await media.arrayBuffer()

    if (!media.ok || mediaBytes.byteLength === 0) {
      throw new Error(`image media URL returned ${media.status}`)
    }

    const log = output.join('')

    if (log.includes('DEMO outbound blocked')) {
      throw new Error('demo mode attempted an outbound call')
    }

    console.log(`comfyui row: demo-comfy (${custom.length} models)`)
    console.log(`image result: ${imageFile} -> ${imagePath}`)
    console.log(`tool result: ${toolFile} -> ${toolPath}`)
    console.log('demo smoke: ok (no provider key, no outbound call)')
  } catch (error) {
    const log = output.join('').split('\n').slice(-40).join('\n')

    console.error(log)
    throw error
  } finally {
    child.kill('SIGTERM')
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
