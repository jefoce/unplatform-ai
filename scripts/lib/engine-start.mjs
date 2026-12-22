// @ts-check
import { fork } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

import { isNil } from 'lodash-es'

const READY_TIMEOUT_MS = 60_000

/**
 * @typedef {{ tool: string, file: string }} EngineEntry
 */

/**
 * Engine entries in a built server. The stable engines dir wins.
 * Older runtimes only have the hashed Next assets.
 * @param {string} dir
 * @returns {Promise<EngineEntry[]>}
 */
async function builtEngineEntries(dir) {
  const stable = await engineEntriesUnder(path.join(dir, 'engines'))

  if (stable.length > 0) {
    return stable
  }

  const assets = path.join(dir, '.next/server/assets')
  const names = await fs.readdir(assets).catch(() => {
    return []
  })

  return names
    .filter((name) => {
      return name.startsWith('session-worker.') && name.endsWith('.mjs')
    })
    .sort()
    .map((name) => {
      return { tool: name, file: path.join(assets, name) }
    })
}

/**
 * @param {string} engines
 * @returns {Promise<EngineEntry[]>}
 */
async function engineEntriesUnder(engines) {
  const tools = await fs.readdir(engines, { withFileTypes: true }).catch(() => {
    return []
  })
  /** @type {EngineEntry[]} */
  const entries = []

  for (const tool of tools) {
    if (!tool.isDirectory()) {
      continue
    }

    const file = path.join(engines, tool.name, 'session-worker.mjs')
    const exists = await fs.access(file).then(
      () => {
        return true
      },
      () => {
        return false
      },
    )

    if (exists) {
      entries.push({ tool: tool.name, file })
    }
  }

  return entries.sort((left, right) => {
    return left.tool.localeCompare(right.tool)
  })
}

/**
 * Environment with no NODE_PATH, so the child resolves packages from its tree only.
 */
export function isolatedEnv() {
  const env = { ...process.env }

  delete env.NODE_PATH

  return env
}

/**
 * @param {unknown} message
 * @returns {boolean}
 */
function isReadyMessage(message) {
  return (
    typeof message === 'object' && message !== null && 'type' in message && message.type === 'ready'
  )
}

/**
 * Kills a child with SIGKILL and resolves after its exit event.
 * @param {{ exitCode: number | null, signalCode: string | null, kill: (signal?: NodeJS.Signals | number) => boolean, once: (event: string, listener: () => void) => unknown }} child
 * @returns {Promise<void>}
 */
export function stopChildAndWait(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    child.once('exit', () => {
      resolve()
    })
    child.kill('SIGKILL')
  })
}

/**
 * @param {string} file
 * @param {string} cwd
 * @returns {Promise<{ ok: boolean, ms: number, stderr: string }>}
 */
function probeEngine(file, cwd) {
  return new Promise((resolve) => {
    const started = performance.now()
    const child = fork(file, [], {
      serialization: 'advanced',
      silent: true,
      cwd,
      env: isolatedEnv(),
      execArgv: [],
    })
    let stderr = ''
    let settled = false
    /** @type {NodeJS.Timeout | null} */
    let timer = null

    /**
     * @param {boolean} ok
     * @param {boolean} isDead
     */
    function finish(ok, isDead = false) {
      if (settled) {
        return
      }

      settled = true

      if (!isNil(timer)) {
        clearTimeout(timer)
      }

      const stopped = isDead ? Promise.resolve() : stopChildAndWait(child)

      stopped.then(() => {
        resolve({ ok, ms: Math.round(performance.now() - started), stderr })
      })
    }

    child.stderr?.setEncoding('utf8')

    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 80_000) {
        stderr += chunk
      }
    })

    child.stdout?.resume()

    child.on('message', (message) => {
      if (isReadyMessage(message)) {
        finish(true)
      }
    })

    child.on('error', (error) => {
      stderr += `\n${error.message}`
      finish(false, true)
    })

    child.on('exit', () => {
      finish(false, true)
    })

    timer = setTimeout(() => {
      finish(false)
    }, READY_TIMEOUT_MS)
  })
}

/**
 * Starts every engine child from an already isolated server root.
 * Returns the rows and the stderr of each failure.
 * @param {string} root
 * @returns {Promise<{ rows: { entry: string, status: string, ms: number }[], errors: { tool: string, stderr: string }[] }>}
 */
export async function checkEngineStarts(root) {
  const entries = await builtEngineEntries(root)
  /** @type {{ entry: string, status: string, ms: number }[]} */
  const rows = []
  /** @type {{ tool: string, stderr: string }[]} */
  const errors = []

  if (entries.length === 0) {
    return { rows, errors: [{ tool: 'engines', stderr: `no engine entries under ${root}` }] }
  }

  for (const entry of entries) {
    const result = await probeEngine(entry.file, root)

    rows.push({ entry: entry.tool, status: result.ok ? 'ready' : 'failed', ms: result.ms })

    if (!result.ok) {
      errors.push({ tool: entry.tool, stderr: result.stderr })
    }
  }

  return { rows, errors }
}

/**
 * Copies a staged server outside the repo, runs the callback there, and removes it.
 * @template T
 * @param {string} dir
 * @param {(root: string) => Promise<T>} callback
 * @returns {Promise<T>}
 */
export async function withIsolatedServer(dir, callback) {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-engine-start-'))
  const root = path.join(parent, 'server')

  try {
    await fs.cp(dir, root, { recursive: true, dereference: true })

    return await callback(root)
  } finally {
    await fs.rm(parent, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
}

/**
 * Starts every engine child in a copy outside the repo with a clean NODE_PATH.
 * @param {string} dir
 * @returns {Promise<{ rows: { entry: string, status: string, ms: number }[], errors: { tool: string, stderr: string }[] }>}
 */
export async function runEngineStartCheck(dir) {
  return withIsolatedServer(dir, (root) => checkEngineStarts(root))
}
