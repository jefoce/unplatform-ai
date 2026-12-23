import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const RETRY_MS = 2_000
const ANNOUNCE_MS = 30_000
const STALE_MS = 30 * 60 * 1_000
const HEARTBEAT_MS = 60_000

export const E2E_LOCK_GIVE_UP_MS = 35 * 60 * 1_000

function e2eLockPath() {
  return path.join(process.env.E2E_LOCK_DIR ?? os.tmpdir(), 'unplatform-e2e.lock')
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

// A crashed run leaves the dir behind. Drop it once it is old enough that no live run owns it.
async function removeIfStale(lockPath) {
  let stats

  try {
    stats = await fs.stat(lockPath)
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false
    }

    throw error
  }

  if (Date.now() - stats.mtimeMs < STALE_MS) {
    return false
  }

  await fs.rm(lockPath, { recursive: true, force: true })
  console.log(`STALE removed ${lockPath}`)

  return true
}

/**
 * Waits for the cross-process browser lock and refreshes it until release.
 * Returns null when the wait passes the give-up bound.
 */
export async function acquireE2eLock() {
  const lockPath = e2eLockPath()

  await fs.mkdir(path.dirname(lockPath), { recursive: true })

  const startedAt = Date.now()
  let nextWaitAt = ANNOUNCE_MS

  for (;;) {
    try {
      await fs.mkdir(lockPath)

      break
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error
      }
    }

    const elapsed = Date.now() - startedAt

    if (elapsed >= E2E_LOCK_GIVE_UP_MS) {
      return null
    }

    if (await removeIfStale(lockPath)) {
      continue
    }

    if (elapsed >= nextWaitAt) {
      console.log(`WAIT ${String(Math.floor(elapsed / 1000))}`)
      nextWaitAt += ANNOUNCE_MS
    }

    await sleep(RETRY_MS)
  }

  // Keep the lock fresh so a run over the stale bound is never treated as dead.
  const heartbeat = setInterval(() => {
    void fs.utimes(lockPath, new Date(), new Date()).catch(() => {
      // The lock may already be gone during shutdown.
    })
  }, HEARTBEAT_MS)

  let isHeld = true

  return {
    lockPath,
    waitMs: Date.now() - startedAt,
    async release() {
      if (!isHeld) {
        return
      }

      isHeld = false
      clearInterval(heartbeat)
      await fs.rm(lockPath, { recursive: true, force: true })
    },
  }
}
