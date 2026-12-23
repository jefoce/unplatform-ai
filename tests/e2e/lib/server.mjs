import { randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { hostEngineTarget } from '../../../scripts/copy-engines.mjs'
import { assertFastBuildMatches, writeFastRecord } from '../../../scripts/lib/e2e-guard.mjs'
import { copyNativePackages } from '../../../scripts/lib/native-packages.mjs'
import { freePort, TEMP_BASE } from './cdp.mjs'
import { fetchRetry } from './fetch-retry.mjs'
import { requestError } from './request-error.mjs'
import { stopChild } from './stop-child.mjs'
import { e2eTimeScale } from './time-scale.mjs'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const STANDALONE_DIR = path.join(ROOT, '.next', 'standalone')
const OUTBOUND_GUARD = path.resolve(import.meta.dirname, 'outbound-guard.cjs')
const TOKEN = 'e2e-session'
const HEALTH_TIMEOUT_MS = 60_000
const RECORD_TIMEOUT_MS = 90_000
const POLL_MS = 250

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function ffmpegPath() {
  const configured = process.env.FFMPEG_PATH?.trim()

  if (configured !== undefined && configured !== '') {
    return configured
  }

  const found = spawnSync('which', ['ffmpeg'], { encoding: 'utf8' })
  const binary = found.status === 0 ? found.stdout.trim() : ''

  if (binary === '') {
    throw new Error('No ffmpeg found. Set FFMPEG_PATH to an ffmpeg binary.')
  }

  return binary
}

/**
 * Builds the production app unless `E2E_SKIP_BUILD=1` says CI already did.
 * Both public flags inline the fast timings, the release build sets neither.
 */
export async function buildApp() {
  if (process.env.E2E_SKIP_BUILD?.trim() === '1') {
    await assertBuiltFast()
    await prepareStandalone()

    return
  }

  const env = {
    ...process.env,
    NEXT_PUBLIC_E2E_FAST: '1',
    NEXT_PUBLIC_E2E_BUILD: '1',
    NEXT_PUBLIC_E2E_TIME_SCALE: String(e2eTimeScale()),
  }

  await new Promise((resolve, reject) => {
    const child = spawn('pnpm', ['build'], { cwd: ROOT, env, stdio: 'inherit' })
    child.on('exit', (code) => {
      if (code === 0) {
        resolve()
        return
      }

      reject(new Error(`pnpm build exited ${String(code)}`))
    })
  })

  await writeFastRecord(path.join(ROOT, '.next'), env)
  await prepareStandalone()
}

/**
 * Next traces no static chunks or public files into the standalone tree.
 * A desktop install stages them beside server.js, so the e2e server copies
 * them the same way and runs the exact server users run.
 */
async function prepareStandalone() {
  await fs.access(path.join(STANDALONE_DIR, 'server.js'))
  await fs.cp(path.join(ROOT, '.next', 'static'), path.join(STANDALONE_DIR, '.next', 'static'), {
    recursive: true,
  })
  await fs.cp(path.join(ROOT, 'public'), path.join(STANDALONE_DIR, 'public'), { recursive: true })
  await copyNativePackages({
    root: ROOT,
    serverDir: STANDALONE_DIR,
    target: hostEngineTarget(),
  })
}

/**
 * Fails when a skipped build has no fast record or a different E2E_FAST or time scale.
 */
async function assertBuiltFast() {
  let record = null

  try {
    record = JSON.parse(await fs.readFile(path.join(ROOT, '.next', 'e2e-fast.json'), 'utf8'))
  } catch {
    record = null
  }

  assertFastBuildMatches(record, process.env.E2E_FAST === '1', e2eTimeScale())
}

const SESSION_URL_PATTERN =
  /\[unplatform-ai\] open (http:\/\/127\.0\.0\.1:\d+\/session#t=[0-9a-f]{64})/

function printedSessionUrl(logs) {
  const found = logs.join('').match(SESSION_URL_PATTERN)

  if (found === null) {
    throw new Error(`Server printed no session URL:\n${logs.join('')}`)
  }

  return found[1]
}

function parseMockSecrets(raw) {
  if (raw === undefined || raw.trim() === '') {
    return {}
  }

  const parsed = JSON.parse(raw)

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('E2E_MOCK_SECRETS must be a JSON object')
  }

  return parsed
}

/**
 * Runs the built standalone server without a shell, so Windows never hits the DEP0190 prompt.
 */
function startCommand() {
  return {
    command: process.execPath,
    args: [path.join(STANDALONE_DIR, 'server.js')],
  }
}

/**
 * Root of the installed model packs. Real-engine cases run against a temp
 * store, so they point the server at the packs in the normal storage root.
 * @returns {string}
 */
export function installedModelsDir() {
  const override = process.env.UNPLATFORM_MODELS_DIR?.trim()

  if (override !== undefined && override !== '') {
    return override
  }

  return path.join(os.homedir(), '.unplatform-ai', 'models')
}

/**
 * One isolated app server on a free port with mock providers and a temp store.
 */
export async function startServer(options = {}) {
  const {
    browserMode = false,
    serverEnv = {},
    storageRoot: existingRoot,
    port: fixedPort,
  } = options
  await fs.mkdir(TEMP_BASE, { recursive: true })

  const storageRoot = existingRoot ?? (await fs.mkdtemp(path.join(TEMP_BASE, 'storage-')))
  const port = fixedPort ?? (await freePort())
  const ffmpeg = ffmpegPath()
  const env = { ...process.env }

  for (const name of Object.keys(env)) {
    if (
      name.startsWith('OPENROUTER_') ||
      name.startsWith('R2_') ||
      name === 'REMOTE_MOCK' ||
      name === 'CUSTOM_ENDPOINT_MOCK'
    ) {
      delete env[name]
    }
  }

  const nodeOptions = [env.NODE_OPTIONS?.trim(), `--require ${OUTBOUND_GUARD}`]
    .filter((part) => part !== undefined && part !== '')
    .join(' ')

  Object.assign(env, {
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
    STORAGE_ROOT: storageRoot,
    OPENROUTER_MOCK: '1',
    REMOTE_MOCK: '1',
    CUSTOM_ENDPOINT_MOCK: '1',
    UPSCALE_MOCK: '1',
    MATTING_MOCK: '1',
    VIDEO_TOOL_MOCK: '1',
    SEGMENT_MOCK: '1',
    RESTORE_MOCK: '1',
    BLUR_MOCK: '1',
    SMOOTH_MOTION_MOCK: '1',
    CLEAN_UP_MOCK: '1',
    E2E: '1',
    E2E_FAST: '1',
    NODE_ENV: 'production',
    FFMPEG_PATH: ffmpeg,
    NODE_OPTIONS: nodeOptions,
    PARENT_PID: String(process.pid),
  })

  if (browserMode) {
    delete env.APP_TOKEN
    delete env.APP_TOKEN_FILE
    delete env.UPAI_DESKTOP
  } else {
    const sessionFile = path.join(storageRoot, 'desktop-session.json')

    await fs.writeFile(
      sessionFile,
      JSON.stringify({ token: TOKEN, parentSecret: TOKEN, bootNonce: 'e2e' }),
      { mode: 0o600 },
    )
    env.APP_TOKEN_FILE = sessionFile
    env.UPAI_DESKTOP = '1'
  }

  // A case overrides or deletes a default by name, with null removing it.
  for (const [name, value] of Object.entries(serverEnv)) {
    if (value === undefined || value === null) {
      delete env[name]
    } else {
      env[name] = value
    }
  }

  const { command, args } = startCommand()
  const logs = []
  const exitState = { code: null, signal: null }
  let stdoutBuffer = ''
  let stdoutText = ''
  let stderrText = ''

  const scenario = (env.E2E_MOCK_KEYCHAIN ?? '').trim() || 'has-access'
  const mockSecrets = new Map(Object.entries(parseMockSecrets(env.E2E_MOCK_SECRETS)))
  let hasDeniedRead = false
  let isNeedsAccessAllowed = false
  let getAllCount = 0
  let lastKeychainReplyAt = 0
  const keychainDelayMs = Number(env.E2E_MOCK_KEYCHAIN_DELAY_MS ?? 0) || 0

  const replyToSecretsBridge = (message) => {
    const { id, op } = message
    const names = [...mockSecrets.keys()]

    if (op === 'probe') {
      if (scenario === 'no-keys') {
        return { id, ok: true, value: JSON.stringify({ state: 'no-keys', names: [] }) }
      }

      if (scenario === 'no-secure-store') {
        return { id, ok: true, value: JSON.stringify({ state: 'no-secure-store', names: [] }) }
      }

      if (scenario === 'denied' && !hasDeniedRead) {
        return { id, ok: true, value: JSON.stringify({ state: 'needs-access', names }) }
      }

      if ((scenario === 'needs-access' || scenario === 'deny-switch') && !isNeedsAccessAllowed) {
        return { id, ok: true, value: JSON.stringify({ state: 'needs-access', names }) }
      }

      return { id, ok: true, value: JSON.stringify({ state: 'has-access', names }) }
    }

    if (scenario === 'denied' && !hasDeniedRead && (op === 'getAll' || op === 'get')) {
      hasDeniedRead = true

      return { id, ok: false, error: 'Keychain access was denied' }
    }

    if (op === 'getAll') {
      getAllCount += 1

      if (scenario === 'deny-switch' && getAllCount > 1) {
        return { id, ok: false, error: 'Keychain access was denied' }
      }

      if (scenario === 'needs-access' || scenario === 'deny-switch') {
        isNeedsAccessAllowed = true
      }

      return { id, ok: true, value: JSON.stringify(Object.fromEntries(mockSecrets)) }
    }

    if (op === 'get') {
      return { id, ok: true, value: mockSecrets.get(message.name) ?? null }
    }

    if (op === 'set') {
      if (scenario === 'deny-save') {
        return { id, ok: false, error: 'Keychain access was denied' }
      }

      if (typeof message.value === 'string' && message.value.length > 0) {
        mockSecrets.set(message.name, message.value)
      }

      return { id, ok: true, value: null }
    }

    if (op === 'remove') {
      mockSecrets.delete(message.name)

      return { id, ok: true, value: null }
    }

    return { id, ok: false, error: 'unknown op' }
  }

  const startChild = () => {
    const next = spawn(command, args, {
      cwd: STANDALONE_DIR,
      env,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    next.on('exit', (code, signal) => {
      exitState.code = code
      exitState.signal = signal
    })

    next.on('error', (error) => {
      stderrText += `spawn error: ${error.message}\n`
    })

    next.stdout.on('data', (chunk) => {
      const text = String(chunk)
      stdoutBuffer += text
      stdoutText += text
      logs.push(text)

      const lines = stdoutBuffer.split(/\r?\n/)
      stdoutBuffer = lines.pop() ?? ''

      for (const line of lines) {
        const marker = line.match(/^@@upai-secrets (\{.*\})$/)

        if (marker !== null) {
          const message = JSON.parse(marker[1])
          const reply = replyToSecretsBridge(message)
          const send = () => {
            lastKeychainReplyAt = Date.now()
            next.stdin.write(`${JSON.stringify(reply)}\n`)
          }

          if (keychainDelayMs > 0 && message.op !== 'probe') {
            setTimeout(send, keychainDelayMs)
          } else {
            send()
          }
        }
      }
    })

    next.stderr.on('data', (chunk) => {
      const text = String(chunk)
      stderrText += text
      logs.push(text)
    })

    return next
  }

  let child = startChild()

  const baseUrl = `http://127.0.0.1:${String(port)}`
  let sessionToken = TOKEN

  const api = async (route, init = {}) => {
    const method = init.method ?? 'GET'
    const url = `${baseUrl}${route}`
    const headers = {
      cookie: `upai_session=${sessionToken}`,
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...init.headers,
    }
    let response

    try {
      response = await fetchRetry({ url, init: { ...init, headers } })
    } catch (error) {
      throw requestError({ method, url, error })
    }

    if (!response.ok) {
      const text = await response.text()
      throw new Error(`${method} ${route}: ${String(response.status)} ${text}`)
    }

    // A delete answers 204, and parsing an empty body throws inside a finally.
    if (response.status === 204) {
      return null
    }

    const text = await response.text()

    if (text.trim() === '') {
      return null
    }

    return JSON.parse(text)
  }

  const waitForReady = async () => {
    const deadline = Date.now() + HEALTH_TIMEOUT_MS

    while (Date.now() < deadline) {
      try {
        const response = await fetch(`${baseUrl}/api/health`)

        if (response.ok) {
          return true
        }
      } catch {
        // Still booting.
      }

      await sleep(POLL_MS)
    }

    return false
  }

  const isReady = await waitForReady()

  if (!isReady) {
    await stopChild({ child })
    throw new Error(`Server did not become ready:\n${logs.join('')}`)
  }

  const sessionUrl = browserMode ? printedSessionUrl(logs) : `${baseUrl}/session#t=${TOKEN}`

  if (browserMode) {
    sessionToken = sessionUrl.split('#t=')[1] ?? TOKEN
  }

  const stop = async () => {
    await stopChild({ child })
  }

  const restart = async () => {
    await stopChild({ child })

    if (!browserMode) {
      const sessionFile = path.join(storageRoot, 'desktop-session.json')

      await fs.writeFile(
        sessionFile,
        JSON.stringify({ token: TOKEN, parentSecret: TOKEN, bootNonce: 'e2e' }),
        { mode: 0o600 },
      )
    }

    stdoutBuffer = ''
    exitState.code = null
    exitState.signal = null
    child = startChild()

    if (!(await waitForReady())) {
      throw new Error(`Server did not restart:\n${logs.join('')}`)
    }
  }

  const diagnostics = () => {
    const tail = (text) => {
      return text.split(/\r?\n/).slice(-80).join('\n')
    }

    return [
      `app server exit code: ${String(exitState.code)} signal: ${String(exitState.signal)}`,
      '--- app server stdout (last 80 lines) ---',
      tail(stdoutText),
      '--- app server stderr (last 80 lines) ---',
      tail(stderrText),
    ].join('\n')
  }

  const server = {
    baseUrl,
    port,
    storageRoot,
    logs,
    diagnostics,
    api,
    stop,
    restart,
    token: sessionToken,
    parentSecret: browserMode ? '' : TOKEN,
    sessionUrl,
    keychainValues: () => {
      return Object.fromEntries(mockSecrets)
    },
    keychainReplyAt: () => {
      return lastKeychainReplyAt
    },
  }

  if (process.env.E2E_EDIT_DELAY_MS) {
    await setEditStackDelay(server, Number(process.env.E2E_EDIT_DELAY_MS))
  }

  const blurPreviewDelayMs =
    serverEnv.E2E_BLUR_PREVIEW_DELAY_MS ?? process.env.E2E_BLUR_PREVIEW_DELAY_MS

  if (blurPreviewDelayMs) {
    await setBlurPreviewDelay(server, Number(blurPreviewDelayMs))
  }

  return server
}

/** Polls the record route until `predicate` accepts the record with `id`. */
export async function waitRecord(server, route, id, predicate, label) {
  const deadline = Date.now() + RECORD_TIMEOUT_MS

  while (Date.now() < deadline) {
    const result = await server.api(`${route}?ids=${id}`)
    const [record] = result.items

    if (record !== undefined && predicate(record)) {
      return record
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Timed out waiting for ${label} ${id}`)
}

function imageBody(prompt, extra = {}) {
  return {
    presetId: 'gemini-nano-banana-2.1',
    prompt,
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
    ...extra,
  }
}

function videoBody(prompt, extra = {}) {
  return {
    presetId: 'wan-3.0',
    tab: 'references',
    prompt,
    audio: true,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '480p',
    frames: { start: null, end: null },
    references: [],
    seed: null,
    ...extra,
  }
}

/**
 * Creates an image record without waiting for it to finish.
 */
export async function createImageRecord(server, prompt) {
  return server.api('/api/images', {
    method: 'POST',
    body: JSON.stringify(imageBody(prompt)),
  })
}

/**
 * Connects a folder through the native pick flow the app uses.
 * Writes the stub the E2E chooser reads, then posts the choose-folder route.
 */
export async function connectFolder(server, folderDir) {
  const chooseFile = path.join(server.storageRoot, 'e2e-choose.txt')

  await fs.writeFile(chooseFile, `${folderDir}\n`)

  try {
    return await server.api('/api/system/choose-folder', {
      method: 'POST',
      body: '{}',
    })
  } finally {
    await fs.rm(chooseFile, { force: true })
  }
}

/**
 * Waits until no image generation is submitting or saving.
 */
export async function settleGenerations(server) {
  const deadline = Date.now() + RECORD_TIMEOUT_MS

  while (Date.now() < deadline) {
    const { activeCount } = await server.api('/api/images?active=1')

    if (activeCount === 0) {
      return
    }

    await sleep(POLL_MS)
  }

  throw new Error('Timed out waiting for image generations to settle')
}

const APP_MANIFEST = path.join(ROOT, 'tests/fixtures/app-manifest.json')

/**
 * Archive identity for a built-in model from the app manifest fixture.
 * A unit test keeps that fixture in sync with the built-in presets.
 */
async function modelArchiveMarker(modelId) {
  const raw = await fs.readFile(APP_MANIFEST, 'utf8')
  const manifest = JSON.parse(raw)
  const model = manifest.models.find((entry) => {
    return entry.id === modelId
  })

  if (model === undefined) {
    throw new Error(`No app manifest entry for the ${modelId} model`)
  }

  return {
    archiveSha256: model.archiveSha256,
    bytes: model.archiveBytes,
    license: model.license,
  }
}

/**
 * Writes the installed marker so a built-in tool pack shows as available.
 */
export async function installBuiltinModel(server, modelId) {
  const marker = await modelArchiveMarker(modelId)
  const dir = path.join(server.storageRoot, 'models', modelId)

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(
    path.join(dir, '.installed.json'),
    `${JSON.stringify({ ...marker, installedAt: new Date().toISOString() })}\n`,
    { mode: 0o600 },
  )
}

/** Saved image record, created through the real submit route and polled to `saved`. */
export async function seedImage(server, prompt, extra) {
  const created = await server.api('/api/images', {
    method: 'POST',
    body: JSON.stringify(imageBody(prompt, extra)),
  })

  return waitRecord(
    server,
    '/api/images',
    created.id,
    (record) => {
      return record.status === 'completed' && record.outputs.length > 0
    },
    'saved image',
  )
}

/**
 * Seeds an edit stack whose cover is the saved output.
 * A plain record has no stack, so a tool that previews one stage has no version.
 */
export async function seedCoverVersion(server, record, output) {
  const versionId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const stack = {
    recordId: record.id,
    coverId: versionId,
    versions: [
      {
        id: versionId,
        parentId: null,
        toolId: 'original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: versionId }),
  })

  return versionId
}

/**
 * Failed image record, using the mock provider's `[fail]` prompt.
 */
export async function seedFailedImage(server, prompt) {
  const created = await server.api('/api/images', {
    method: 'POST',
    body: JSON.stringify(imageBody(`[fail] ${prompt}`)),
  })

  return waitRecord(
    server,
    '/api/images',
    created.id,
    (record) => {
      return record.outputs.some((output) => {
        return output.status === 'failed'
      })
    },
    'failed image',
  )
}

/**
 * Creates a video record without waiting for it to finish.
 */
export async function createVideoRecord(server, prompt, extra) {
  return server.api('/api/generations', {
    method: 'POST',
    body: JSON.stringify(videoBody(prompt, extra)),
  })
}

/**
 * Completed video record, created through the real submit route and polled.
 */
export async function seedVideo(server, prompt, extra) {
  const created = await server.api('/api/generations', {
    method: 'POST',
    body: JSON.stringify(videoBody(prompt, extra)),
  })

  return waitRecord(
    server,
    '/api/generations',
    created.id,
    (record) => {
      return record.status === 'completed'
    },
    'completed video',
  )
}

/**
 * Failed video record, using the mock provider's `[fail]` prompt.
 */
export async function seedFailedVideo(server, prompt) {
  const created = await server.api('/api/generations', {
    method: 'POST',
    body: JSON.stringify(videoBody(`[fail] ${prompt}`, { resolution: '480p' })),
  })

  return waitRecord(
    server,
    '/api/generations',
    created.id,
    (record) => {
      return record.status === 'failed'
    },
    'failed video',
  )
}

/**
 * Failed Gemini video record with the mock provider's storage-off raw error.
 */
export async function seedStorageOffVideo(server, prompt) {
  const created = await server.api('/api/generations', {
    method: 'POST',
    body: JSON.stringify(
      videoBody(`[fail] [storage-off] ${prompt}`, {
        presetId: 'gemini-omni-1.2-flash',
        resolution: '720p',
      }),
    ),
  })

  return waitRecord(
    server,
    '/api/generations',
    created.id,
    (record) => {
      return record.status === 'failed'
    },
    'failed storage-off video',
  )
}

/**
 * Sets the edit stack response delay for the version-refetch case.
 */
export async function setEditStackDelay(server, ms) {
  const response = await fetch(`${server.baseUrl}/api/dev/edit-stack-delay`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ms }),
  })

  if (response.status !== 204) {
    throw new Error(`Edit stack delay answered ${String(response.status)}`)
  }
}

/**
 * Sets the blur preview response delay for the version-switch case.
 */
export async function setBlurPreviewDelay(server, ms) {
  const response = await fetch(`${server.baseUrl}/api/dev/blur-preview-delay`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ms }),
  })

  if (response.status !== 204) {
    throw new Error(`Blur preview delay answered ${String(response.status)}`)
  }
}

/**
 * Clears the blur preview render count before a measured drag.
 */
export async function resetBlurPreviewRenders(server) {
  const response = await fetch(`${server.baseUrl}/api/dev/blur-preview-renders`, {
    method: 'DELETE',
    headers: { cookie: `upai_session=${server.token}` },
  })

  if (response.status !== 204) {
    throw new Error(`Blur preview renders reset answered ${String(response.status)}`)
  }
}

/**
 * The blur previews the engine rendered since the last reset.
 */
export async function readBlurPreviewRenders(server) {
  const response = await fetch(`${server.baseUrl}/api/dev/blur-preview-renders`, {
    headers: { cookie: `upai_session=${server.token}` },
  })

  if (response.status !== 200) {
    throw new Error(`Blur preview renders answered ${String(response.status)}`)
  }

  const body = await response.json()

  return Number(body.renders)
}

/**
 * One page of image records. A transient failure is a real failure here.
 */
export async function readImagePage(server, query = '') {
  return server.api(`/api/images?limit=50${query}`)
}
