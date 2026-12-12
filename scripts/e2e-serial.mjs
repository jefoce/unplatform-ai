#!/usr/bin/env node
// Serializes e2e runs across worktrees. One lock dir, one browser at a time.
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { parseVmStat, peakOverBaseline } from './lib/vmstat.mjs'

const run = promisify(execFile)
const LOCK_PATH = path.join(process.env.E2E_LOCK_DIR ?? os.tmpdir(), 'unplatform-e2e.lock')
const ROOT = path.join(import.meta.dirname, '..')
const RETRY_MS = 2_000
const ANNOUNCE_MS = 30_000
const STALE_MS = 30 * 60 * 1_000
const GIVE_UP_MS = 35 * 60 * 1_000
const HEARTBEAT_MS = 60_000
const SAMPLE_MS = 2_000
const BASELINE_MS = 10_000
const MIB = 1024 * 1024

let isHeld = false

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function readMemoryBytes() {
  try {
    const { stdout } = await run('vm_stat')

    return parseVmStat(stdout)
  } catch {
    return null
  }
}

async function collectMemory(samples, durationMs) {
  const startedAt = Date.now()

  for (;;) {
    const bytes = await readMemoryBytes()

    if (bytes !== null) {
      samples.push(bytes)
    }

    if (Date.now() - startedAt >= durationMs) {
      return
    }

    await sleep(SAMPLE_MS)
  }
}

/**
 * Samples memory until the returned stop function is awaited.
 */
function startSampler(samples) {
  let isRunning = true

  const done = (async () => {
    while (isRunning) {
      const bytes = await readMemoryBytes()

      if (bytes !== null) {
        samples.push(bytes)
      }

      await sleep(SAMPLE_MS)
    }
  })()

  return async () => {
    isRunning = false
    await done
  }
}

function printMemory(baselineSamples, runSamples) {
  const baseline = Math.max(...baselineSamples)
  const overBaseline = peakOverBaseline(runSamples, baseline)
  const peak = baseline + overBaseline

  console.log(`MEM baseline ${String(Math.round(baseline / MIB))}`)
  console.log(`MEM peak ${String(Math.round(peak / MIB))}`)
  console.log(`MEM peak-baseline ${String(Math.round(overBaseline / MIB))}`)
}

// A crashed run leaves the dir behind. Drop it once it is old enough that no live run owns it.
async function removeIfStale() {
  let stats

  try {
    stats = await fs.stat(LOCK_PATH)
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false
    }

    throw error
  }

  if (Date.now() - stats.mtimeMs < STALE_MS) {
    return false
  }

  await fs.rm(LOCK_PATH, { recursive: true, force: true })
  console.log(`STALE removed ${LOCK_PATH}`)

  return true
}

async function releaseLock() {
  if (!isHeld) {
    return
  }

  isHeld = false
  await fs.rm(LOCK_PATH, { recursive: true, force: true })
}

// Returns the acquire start time, or null when the wait passed the give-up bound.
async function acquireLock() {
  await fs.mkdir(path.dirname(LOCK_PATH), { recursive: true })

  const startedAt = Date.now()
  let nextWaitAt = ANNOUNCE_MS

  for (;;) {
    try {
      await fs.mkdir(LOCK_PATH)
      return startedAt
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error
      }
    }

    const elapsed = Date.now() - startedAt

    if (elapsed >= GIVE_UP_MS) {
      return null
    }

    if (await removeIfStale()) {
      continue
    }

    if (elapsed >= nextWaitAt) {
      console.log(`WAIT ${String(Math.floor(elapsed / 1000))}`)
      nextWaitAt += ANNOUNCE_MS
    }

    await sleep(RETRY_MS)
  }
}

function runE2e(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['tests/e2e/run.mjs', ...args], {
      cwd: ROOT,
      stdio: 'inherit',
    })

    child.once('error', reject)
    child.once('exit', (code) => {
      resolve(code ?? 1)
    })
  })
}

function handleSignal(signal) {
  void releaseLock().finally(() => {
    process.kill(process.pid, signal)
  })
}

process.once('SIGINT', () => {
  handleSignal('SIGINT')
})

process.once('SIGTERM', () => {
  handleSignal('SIGTERM')
})

async function main() {
  process.env.E2E_FAST ||= '1'

  const startedAt = await acquireLock()

  if (startedAt === null) {
    console.error(`LOCK timeout after ${String(GIVE_UP_MS / 1000)}s`)

    process.exit(2)
  }

  isHeld = true
  console.log(`LOCK wait ${String(Date.now() - startedAt)}`)

  const isMemory = process.argv.includes('--memory') || process.env.E2E_MEMORY?.trim() === '1'
  const childArgs = process.argv.slice(2).filter((arg) => {
    return arg !== '--memory'
  })
  const baselineSamples = []
  const runSamples = []
  let exitCode = 0
  let heartbeat = null
  let stopSampler = null

  try {
    // Keep the lock fresh so a run over the stale bound is never treated as dead.
    heartbeat = setInterval(() => {
      void fs.utimes(LOCK_PATH, new Date(), new Date()).catch(() => {
        // The lock may already be gone during shutdown.
      })
    }, HEARTBEAT_MS)

    if (isMemory) {
      await collectMemory(baselineSamples, BASELINE_MS)
      stopSampler = startSampler(runSamples)
    }

    exitCode = await runE2e(childArgs)
  } finally {
    if (stopSampler !== null) {
      await stopSampler()
    }

    if (heartbeat !== null) {
      clearInterval(heartbeat)
    }

    await releaseLock()
  }

  if (isMemory && baselineSamples.length > 0) {
    printMemory(baselineSamples, runSamples)
  }

  process.exit(exitCode)
}

main().catch((error) => {
  console.error(error)

  process.exit(1)
})
