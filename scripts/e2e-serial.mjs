#!/usr/bin/env node
// Serializes e2e runs across worktrees. One lock dir, one browser at a time.
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const LOCK_PATH = path.join(process.env.E2E_LOCK_DIR ?? os.tmpdir(), 'unplatform-e2e.lock')
const ROOT = path.join(import.meta.dirname, '..')
const RETRY_MS = 2_000
const ANNOUNCE_MS = 30_000
const STALE_MS = 30 * 60 * 1_000
const GIVE_UP_MS = 35 * 60 * 1_000

let isHeld = false

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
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

function runE2e() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['tests/e2e/run.mjs', ...process.argv.slice(2)], {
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
  const startedAt = await acquireLock()

  if (startedAt === null) {
    console.error(`LOCK timeout after ${String(GIVE_UP_MS / 1000)}s`)

    process.exit(2)
  }

  isHeld = true
  const waited = Math.floor((Date.now() - startedAt) / 1000)
  console.log(`LOCK acquired after ${String(waited)}s`)

  let exitCode = 0

  try {
    exitCode = await runE2e()
  } finally {
    await releaseLock()
  }

  process.exit(exitCode)
}

main().catch((error) => {
  console.error(error)

  process.exit(1)
})
