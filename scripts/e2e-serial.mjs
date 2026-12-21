#!/usr/bin/env node
// Serializes e2e runs across worktrees. One lock dir, one browser at a time.
import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

import { acquireE2eLock, E2E_LOCK_GIVE_UP_MS } from './lib/e2e-lock.mjs'
import { parseVmStat, peakOverBaseline } from './lib/vmstat.mjs'

const run = promisify(execFile)
const ROOT = path.join(import.meta.dirname, '..')
const SAMPLE_MS = 2_000
const BASELINE_MS = 10_000
const MIB = 1024 * 1024

let lock = null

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

function runE2e(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['tests/e2e/run.mjs', ...args], {
      cwd: ROOT,
      env: { ...process.env, E2E_SERIAL_CHILD: '1' },
      stdio: 'inherit',
    })

    child.once('error', reject)
    child.once('exit', (code) => {
      resolve(code ?? 1)
    })
  })
}

function handleSignal(signal) {
  void (lock?.release() ?? Promise.resolve()).finally(() => {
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

  lock = await acquireE2eLock()

  if (lock === null) {
    console.error(`LOCK timeout after ${String(E2E_LOCK_GIVE_UP_MS / 1000)}s`)

    process.exit(2)
  }

  console.log(`LOCK wait ${String(lock.waitMs)}`)

  const isMemory = process.argv.includes('--memory') || process.env.E2E_MEMORY?.trim() === '1'
  const childArgs = process.argv.slice(2).filter((arg) => {
    return arg !== '--memory'
  })
  const baselineSamples = []
  const runSamples = []
  let exitCode = 0
  let stopSampler = null

  try {
    if (isMemory) {
      await collectMemory(baselineSamples, BASELINE_MS)
      stopSampler = startSampler(runSamples)
    }

    exitCode = await runE2e(childArgs)
  } finally {
    if (stopSampler !== null) {
      await stopSampler()
    }

    await lock.release()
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
