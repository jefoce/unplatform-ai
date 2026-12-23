#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { runEngineStartCheck } from './lib/engine-start.mjs'
import { unpackArchive } from './lib/server-archive.mjs'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const TAURI_DIR = path.join(ROOT, 'src-tauri')
const BINARIES_DIR = path.join(TAURI_DIR, 'binaries')
const RESOURCES_DIR = path.join(TAURI_DIR, 'resources', 'server')
const APP_BUNDLE_DIRS = ['release', 'cargo/release']
const CHUNK_REFERENCE = /server\/chunks\/[^"'\\\s)]+/g
const SESSION_COOKIE = 'upai_session'
const HEALTH_TIMEOUT_MS = 60_000
const COMPLETE_TIMEOUT_MS = 90_000
const EXIT_TIMEOUT_MS = 10_000
const POLL_MS = 500
const args = process.argv.slice(2)

/** Target triple from `--target`, the Tauri env, or this machine. */
function targetTriple() {
  const inline = args.find((arg) => arg.startsWith('--target='))
  const requested =
    inline?.slice('--target='.length) ??
    (args.includes('--target') ? args[args.indexOf('--target') + 1] : undefined) ??
    process.env.TAURI_ENV_TARGET_TRIPLE
  if (requested) return requested

  const arch = { arm64: 'aarch64', x64: 'x86_64' }[process.arch]
  if (!arch) throw new Error(`Unsupported CPU architecture: ${process.arch}`)
  if (process.platform === 'darwin') return `${arch}-apple-darwin`
  if (process.platform === 'linux') return `${arch}-unknown-linux-gnu`
  if (process.platform === 'win32') return `${arch}-pc-windows-msvc`
  throw new Error(`Unsupported platform: ${process.platform}`)
}

async function freePort() {
  const server = net.createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}

/** Polls `fn` until it returns a value or the deadline passes. */
async function waitFor(fn, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      const value = await fn()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  throw new Error(`${message}${lastError ? `: ${lastError.message}` : ''}`)
}

/** Every script tag on the page carries the nonce from the CSP header. */
async function assertNonceCsp(page) {
  const csp = page.headers.get('content-security-policy') ?? ''
  const script = csp.split('; ').find((directive) => directive.startsWith('script-src')) ?? ''
  const nonce = script.match(/'nonce-([^']+)'/)?.[1]

  if (!nonce) throw new Error(`CSP has no script nonce: ${csp}`)
  if (!script.includes("'strict-dynamic'")) throw new Error(`CSP lacks strict-dynamic: ${script}`)
  if (script.includes("'unsafe-inline'")) throw new Error(`CSP allows inline scripts: ${script}`)

  const html = await page.text()
  const tags = html.match(/<script\b[^>]*>/gi) ?? []

  if (tags.length === 0) throw new Error('Page rendered no script tags')

  for (const tag of tags) {
    if (!tag.includes(`nonce="${nonce}"`)) throw new Error(`Script tag without the nonce: ${tag}`)
  }
}

/** Diagnostic view of a generation record while polling. */
function recordSnapshot(record) {
  return {
    status: record.status ?? null,
    submit: { stage: record.submit?.stage ?? null },
    download: record.download ?? null,
    error: record.error ?? null,
    job: record.job ?? null,
  }
}

/** True for a RIFF/WEBP container, the only format the thumb route serves. */
function isWebp(bytes) {
  if (bytes.byteLength < 12) return false

  const header = Buffer.from(bytes).subarray(0, 12).toString('latin1')

  return header.startsWith('RIFF') && header.endsWith('WEBP')
}

/** Last non-empty lines of a log file, empty when the file is missing. */
async function logTail(file, count) {
  const text = await fs.readFile(file, 'utf8').catch(() => '')
  return text.split(/\r?\n/).filter(Boolean).slice(-count)
}

/**
 * True when `file` exists.
 */
async function exists(file) {
  return fs.access(file).then(
    () => true,
    () => false,
  )
}

/**
 * Route and instrumentation files under a Next build root.
 */
async function entryFiles(root) {
  const serverDir = path.join(root, 'server')
  const entries = await fs
    .readdir(serverDir, { recursive: true, withFileTypes: true })
    .catch((error) => {
      if (error.code === 'ENOENT') {
        return []
      }

      throw error
    })

  return entries
    .filter((entry) => {
      if (!entry.isFile()) {
        return false
      }

      const file = path.relative(serverDir, path.join(entry.parentPath, entry.name))
      const relative = file.split(path.sep).join('/')

      return (
        relative === 'instrumentation.js' ||
        (relative.startsWith('app/') && relative.endsWith('/route.js'))
      )
    })
    .map((entry) => path.join(entry.parentPath, entry.name))
}

/**
 * Chunk files that route and instrumentation files reference.
 */
export async function bundleChunkRefs(root) {
  const refs = new Set()

  for (const file of await entryFiles(root)) {
    const text = await fs.readFile(file, 'utf8')

    for (const [reference] of text.matchAll(CHUNK_REFERENCE)) {
      refs.add(reference)
    }
  }

  return [...refs].sort()
}

/**
 * Referenced chunks that the build root does not contain.
 */
export async function missingBundleChunks(root) {
  const missing = []

  for (const reference of await bundleChunkRefs(root)) {
    if (!(await exists(path.join(root, reference)))) {
      missing.push(reference)
    }
  }

  return missing
}

/**
 * Built macOS app from SMOKE_APP or the Tauri bundle output.
 */
async function findApp() {
  const configured = process.env.SMOKE_APP
  if (configured) {
    const app = path.resolve(configured)
    if (!(await exists(app))) {
      throw new Error(`SMOKE_APP does not exist: ${app}`)
    }

    return app
  }

  for (const dir of APP_BUNDLE_DIRS) {
    const macOSDir = path.join(TAURI_DIR, 'target', dir, 'bundle', 'macos')
    const names = await fs.readdir(macOSDir).catch(() => [])
    const app = names.find((name) => name.endsWith('.app'))
    if (app) {
      return path.join(macOSDir, app)
    }
  }

  throw new Error(
    'No built app found. Run pnpm tauri build --bundles app first, ' +
      'or set SMOKE_APP, or set SMOKE_STAGED=1 for the staged tree.',
  )
}

/**
 * Extracts the zstd server archive of an app into `dir`.
 */
export async function extractServer(app, dir) {
  const archive = path.join(app, 'Contents', 'Resources', 'server.tar.zst')

  await unpackArchive(archive, dir)
}

/**
 * Fails unless the archive matches the app build id and holds every referenced chunk.
 */
async function assertAppBundle(app, root) {
  const resources = path.join(app, 'Contents', 'Resources')
  const expected = (await fs.readFile(path.join(resources, 'server.build-id'), 'utf8')).trim()
  const actual = (await fs.readFile(path.join(root, '.next', 'BUILD_ID'), 'utf8')).trim()

  if (expected !== actual) {
    throw new Error(`server.build-id is ${expected} but the archive has ${actual}`)
  }

  const missing = await missingBundleChunks(path.join(root, '.next'))
  if (missing.length > 0) {
    throw new Error(
      `The bundled server is missing ${missing.length} referenced chunk(s):\n${missing.join('\n')}`,
    )
  }

  return actual
}

function envFor(root, port, ffmpeg, smokeFolder) {
  const env = { ...process.env }
  for (const name of Object.keys(env)) {
    if (name.startsWith('OPENROUTER_') || name.startsWith('R2_') || name === 'REMOTE_MOCK') {
      delete env[name]
    }
  }
  Object.assign(env, {
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
    APP_TOKEN: 'smoke',
    STORAGE_ROOT: root,
    FFMPEG_PATH: ffmpeg,
    OPENROUTER_MOCK: '1',
    UNPLATFORM_SMOKE_FOLDER: smokeFolder,
    ...(process.platform === 'linux' ? { UPAI_SECRETS_BACKEND: 'file' } : {}),
    NODE_ENV: 'production',
  })
  return env
}

function stopSmokeChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    const timer = setTimeout(resolve, EXIT_TIMEOUT_MS)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
    child.kill()
  })
}

async function main() {
  const triple = targetTriple()
  const windows = triple.includes('windows')
  const exe = windows ? '.exe' : ''
  const staged = process.env.SMOKE_STAGED === '1'
  let serverRoot = RESOURCES_DIR
  let serverBinary = path.join(BINARIES_DIR, `unplatform-ai-server-${triple}${exe}`)
  let ffmpeg = path.join(BINARIES_DIR, `unplatform-ai-ffmpeg-${triple}${exe}`)
  let appPath = null
  let extractRoot = null

  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-smoke-'))
  const mediaDir = path.join(root, 'media')
  const logsDir = path.join(root, 'logs')
  const logFile = path.join(logsDir, 'server.log')
  const fixture = path.join(mediaDir, 'fixture.png')
  const outsideFixture = path.join(root, 'outside.png')
  let child
  let output = ''
  let cookie = ''
  let lastRecord = null

  try {
    let buildId = ''

    if (staged) {
      for (const file of [serverBinary, ffmpeg, path.join(serverRoot, 'server.js')]) {
        await fs.access(file).catch(() => {
          throw new Error(`Missing ${path.relative(ROOT, file)}. Run pnpm desktop:prepare first.`)
        })
      }
      buildId = await fs
        .readFile(path.join(serverRoot, '.next', 'BUILD_ID'), 'utf8')
        .then((text) => text.trim())
        .catch(() => 'unknown')
    } else {
      appPath = await findApp()
      extractRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-smoke-app-'))
      await extractServer(appPath, extractRoot)
      serverRoot = extractRoot
      serverBinary = path.join(appPath, 'Contents', 'MacOS', `unplatform-ai-server${exe}`)
      ffmpeg = path.join(appPath, 'Contents', 'MacOS', `unplatform-ai-ffmpeg${exe}`)
      buildId = await assertAppBundle(appPath, serverRoot)
    }

    await fs.mkdir(mediaDir, { recursive: true })

    const engineStart = await runEngineStartCheck(serverRoot)
    if (engineStart.errors.length > 0) {
      const details = engineStart.errors.map((error) => {
        return `${error.tool}: ${error.stderr.trim() || 'no stderr'}`
      })
      throw new Error(`Engine children failed to start from the server:\n${details.join('\n')}`)
    }
    console.log(`[smoke] ${engineStart.rows.length} engine children started from an isolated copy`)

    execFileSync(
      ffmpeg,
      ['-f', 'lavfi', '-i', 'color=c=red:s=640x480', '-frames:v', '1', '-y', fixture],
      {
        stdio: 'pipe',
      },
    )

    await fs.copyFile(fixture, outsideFixture)

    const port = await freePort()
    const base = `http://127.0.0.1:${port}`
    await fs.mkdir(logsDir, { recursive: true })
    child = spawn(serverBinary, ['server.js'], {
      cwd: serverRoot,
      env: envFor(root, port, ffmpeg, mediaDir),
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const bridgeValues = new Map()

    /** Answers one `@@upai-secrets` request on the child's stdin. */
    function replyToBridge(payload) {
      let request
      try {
        request = JSON.parse(payload)
      } catch {
        console.error('[smoke] invalid secrets bridge request')
        process.exit(1)
      }
      if (!Number.isFinite(request?.id)) {
        console.error('[smoke] secrets bridge request has no id')
        process.exit(1)
      }

      const { id } = request
      let reply
      if (request.op === 'probe') {
        reply = {
          id,
          ok: true,
          value: JSON.stringify({ state: 'has-access', names: [] }),
        }
      } else if (request.op === 'getAll') {
        reply = { id, ok: true, value: JSON.stringify(Object.fromEntries(bridgeValues)) }
      } else if (request.op === 'get') {
        reply = { id, ok: true, value: bridgeValues.get(request.name) ?? null }
      } else if (request.op === 'set') {
        const isValid = typeof request.value === 'string' && request.value.length > 0
        if (isValid) bridgeValues.set(request.name, request.value)
        reply = isValid
          ? { id, ok: true, value: null }
          : { id, ok: false, error: 'value must be 1 to 4096 bytes' }
      } else if (request.op === 'remove') {
        bridgeValues.delete(request.name)
        reply = { id, ok: true, value: null }
      } else {
        reply = { id, ok: false, error: 'unknown op' }
      }

      const timer = setTimeout(() => {
        console.error(`[smoke] secrets bridge request ${id} got no reply`)
        process.exit(1)
      }, 60_000)
      timer.unref()

      child.stdin.write(`${JSON.stringify(reply)}\n`, (error) => {
        clearTimeout(timer)
        if (error) {
          console.error(`[smoke] secrets bridge reply failed: ${error.message}`)
          process.exit(1)
        }
      })
    }

    let stdoutBuffer = ''
    child.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk
      const lines = stdoutBuffer.split('\n')
      stdoutBuffer = lines.pop() ?? ''
      for (const line of lines) {
        if (line.startsWith('@@upai-secrets ')) {
          replyToBridge(line.slice('@@upai-secrets '.length))
          continue
        }
        output += `${line}\n`
        appendFileSync(logFile, `${line}\n`)
      }
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
      appendFileSync(logFile, chunk)
    })
    const exited = new Promise((resolve) =>
      child.once('exit', (code, signal) => resolve({ code, signal })),
    )

    const api = (route, options = {}) =>
      fetch(`${base}${route}`, {
        redirect: 'manual',
        ...options,
        headers: {
          ...(cookie ? { cookie } : {}),
          ...(options.body != null ? { 'content-type': 'application/json' } : {}),
          ...options.headers,
        },
      })

    await waitFor(
      async () => {
        const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(2000) })
        const body = await res.json()
        return res.ok && body.ready === true
      },
      HEALTH_TIMEOUT_MS,
      'Server never became ready',
    )

    const anonymous = await fetch(`${base}/api/settings/secrets`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({ values: {} }),
    })
    if (anonymous.status !== 401) {
      throw new Error(`Write without a session returned ${anonymous.status}`)
    }

    const session = await fetch(`${base}/api/session`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({ token: 'smoke' }),
    })
    if (session.status !== 204) throw new Error(`Session returned ${session.status}`)
    const setCookie = session.headers.get('set-cookie') ?? ''
    if (!setCookie.startsWith(`${SESSION_COOKIE}=`)) throw new Error('Session did not set a cookie')
    cookie = `${SESSION_COOKIE}=${setCookie.slice(SESSION_COOKIE.length + 1).split(';')[0]}`

    await assertNonceCsp(await api('/'))

    const secrets = await api('/api/settings/secrets', {
      method: 'PUT',
      body: JSON.stringify({ values: { OPENROUTER_API_KEY: 'sk-or-v1-test' } }),
    })
    const secretBody = await secrets.json()
    if (secrets.status !== 200 || secretBody.keys?.OPENROUTER_API_KEY?.set !== true) {
      throw new Error(`Secrets PUT failed (${secrets.status})`)
    }

    const settingsTest = await api('/api/settings/test', {
      method: 'POST',
      body: JSON.stringify({ target: 'openrouter' }),
    })
    const settingsTestBody = await settingsTest.json().catch(() => null)
    if (
      settingsTest.status !== 200 ||
      settingsTestBody?.ok !== true ||
      settingsTestBody?.mock !== true ||
      settingsTestBody?.error != null
    ) {
      throw new Error(
        `Settings test failed (${settingsTest.status}): ${JSON.stringify(settingsTestBody)}`,
      )
    }

    const builtin = await api('/api/models/builtin')
    const builtinType = builtin.headers.get('content-type') ?? ''
    const builtinBody = await builtin.json().catch(() => null)
    if (builtin.status !== 200 || !builtinType.includes('application/json')) {
      throw new Error(`Builtin models did not answer JSON (${builtin.status} ${builtinType})`)
    }
    if (!Array.isArray(builtinBody)) {
      throw new Error(`Builtin models body is not a list: ${JSON.stringify(builtinBody)}`)
    }

    const missingModel = await api('/api/models/does-not-exist/download', { method: 'POST' })
    const missingType = missingModel.headers.get('content-type') ?? ''
    const missingBody = await missingModel.json().catch(() => null)
    if (missingType.includes('text/html')) {
      throw new Error(`Model download answered HTML (${missingModel.status} ${missingType})`)
    }
    if (
      missingModel.status !== 404 ||
      !missingType.includes('application/json') ||
      missingBody?.error !== 'Model not found'
    ) {
      throw new Error(
        `Unknown model download answered ${missingModel.status}: ${JSON.stringify(missingBody)}`,
      )
    }

    // A connected folder needs a native pick. The smoke server answers the picker with its folder.
    const folder = await api('/api/system/choose-folder', {
      method: 'POST',
      body: JSON.stringify({}),
    })
    const connected = await folder.json()
    if (folder.status !== 201 || !connected.id) {
      throw new Error(`Folder connect failed (${folder.status}): ${JSON.stringify(connected)}`)
    }

    const refused = await api('/api/uploads/link', {
      method: 'POST',
      body: JSON.stringify({ absPath: outsideFixture }),
    })
    if (refused.status !== 403) {
      throw new Error(`Link outside the connected folder returned ${refused.status}, expected 403`)
    }

    const link = await api('/api/uploads/link', {
      method: 'POST',
      body: JSON.stringify({ absPath: fixture }),
    })
    const upload = await link.json()
    if (link.status !== 201 || !upload.id || !upload.linkMode) {
      throw new Error(`Link upload failed (${link.status})`)
    }

    const create = await api('/api/generations', {
      method: 'POST',
      body: JSON.stringify({
        presetId: 'wan-3.0',
        tab: 'frames',
        prompt: 'smoke',
        audio: false,
        duration: 5,
        aspectRatio: '16:9',
        resolution: '480p',
        frames: { start: upload.id, end: null },
        references: [],
        seed: null,
      }),
    })
    const record = await create.json()
    if (create.status !== 201 || !record.id) {
      throw new Error(`Create generation failed (${create.status}): ${JSON.stringify(record)}`)
    }
    lastRecord = recordSnapshot(record)

    const completed = await waitFor(
      async () => {
        const res = await api(`/api/generations?ids=${encodeURIComponent(record.id)}`)
        const body = await res.json()
        const item = body.items?.find((entry) => entry.id === record.id)
        if (item) lastRecord = recordSnapshot(item)
        if (item?.status === 'failed')
          throw new Error(`Generation failed: ${item.error ?? 'unknown'}`)
        const done = item?.status === 'completed' && item.output?.video && !item.download
        return done ? item : null
      },
      COMPLETE_TIMEOUT_MS,
      'Generation did not complete',
    )

    const video = await api(`/api/media/videos/${completed.id}.mp4`)
    const videoBytes = await video.arrayBuffer()
    if (video.status !== 200 || videoBytes.byteLength === 0) {
      throw new Error(
        `Video fetch failed (${video.status}): ${Buffer.from(videoBytes).toString('utf8').slice(0, 300)}`,
      )
    }

    const preview = completed.output?.preview
    if (!preview) {
      throw new Error(
        `Completed record ${completed.id} has no preview name (output.preview is ${preview})`,
      )
    }

    const thumb = await api(`/api/thumbs/videos/${encodeURIComponent(preview)}?w=320`)
    const thumbBytes = new Uint8Array(await thumb.arrayBuffer())
    const contentType = thumb.headers.get('content-type') ?? ''
    if (thumb.status !== 200 || thumbBytes.byteLength === 0) {
      throw new Error(`Thumb fetch failed (${thumb.status}) for ${preview}`)
    }
    if (contentType !== 'image/webp') {
      throw new Error(`Thumb content type is ${contentType}, expected image/webp`)
    }
    if (!isWebp(thumbBytes)) {
      throw new Error(`Thumb is not a WebP image (${thumbBytes.byteLength} bytes)`)
    }

    const shutdown = await api('/api/system/shutdown', { method: 'POST' })
    if (shutdown.status !== 202) throw new Error(`Shutdown returned ${shutdown.status}`)

    const exit = await Promise.race([
      exited,
      new Promise((resolve) => setTimeout(() => resolve(null), EXIT_TIMEOUT_MS)),
    ])
    if (!exit) throw new Error('Server did not exit after shutdown')
    if (exit.code !== 0) throw new Error(`Server exited with ${exit.code ?? exit.signal}`)

    const lock = path.join(root, 'server.lock')
    const lockExists = await fs.stat(lock).then(
      () => true,
      () => false,
    )
    if (lockExists) throw new Error('server.lock was not removed')

    console.log(`[smoke] source: ${appPath ?? path.relative(ROOT, serverRoot)}`)
    console.log(`[smoke] build id: ${buildId}`)
    console.log(
      `[smoke] ${triple}: health, session, secrets, settings test, models, folder, link, link refusal, frames job, media, thumb, shutdown`,
    )
  } catch (error) {
    if (lastRecord) console.error(`[smoke] last record: ${JSON.stringify(lastRecord)}`)
    const log = await logTail(logFile, 50)
    if (log.length)
      console.error(`[smoke] last ${log.length} lines of server.log:\n${log.join('\n')}`)
    const lines = output.split(/\r?\n/).filter(Boolean).slice(-100)
    if (lines.length)
      console.error(`[smoke] last ${lines.length} server lines:\n${lines.join('\n')}`)
    throw error
  } finally {
    await stopSmokeChild(child)
    if (extractRoot) {
      await fs.rm(extractRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
    }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main()
  } catch (error) {
    console.error(`[smoke] ${error.message}`)
    process.exit(1)
  }
}
