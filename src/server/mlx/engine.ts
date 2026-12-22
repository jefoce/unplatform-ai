import 'server-only'

import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { MlxEngineState, MlxEngineView } from '@/core/mlx/installed-model'

import { HttpError } from '../errors'
import { renameDir } from '../fs/atomic-file'
import { removeTreeIn } from '../fs/remove-tree'
import { globalState } from '../global-state'
import { sizeOrNull } from '../models/store'
import { ENGINES_DIR, STORAGE_ROOT } from '../paths'
import { hashFile } from '../storage/hash'

const run = promisify(execFile)

export const MLX_ENGINE_VERSION = '0.2.0'

/** Darwin 24 is macOS 15. */
const MIN_DARWIN_MAJOR = 24

/**
 * Stands in for the release download until the bundle is hosted.
 * `scripts/mlx/pack-bundle.sh` writes both files.
 */
const BUNDLE_FILE = path.join(STORAGE_ROOT, 'mlx-bundle.tar.gz')
const BUNDLE_HASH_FILE = `${BUNDLE_FILE}.sha256`

const ENGINE_ROOT = path.join(ENGINES_DIR, 'mlx')

/** Results and uploads of this session. The app copies a result into History at once. */
export const MLX_WORK_DIR = path.join(ENGINES_DIR, 'mlx-work')
export const MLX_BIN_DIR = path.join(MLX_WORK_DIR, 'bin')

interface EngineTask {
  state: Extract<MlxEngineState, 'installing' | 'failed'> | null
  error: string | null
}

const task = globalState<EngineTask>('mlxEngineTask', () => {
  return { state: null, error: null }
})

export function mlxEngineDir(): string {
  return path.join(ENGINE_ROOT, MLX_ENGINE_VERSION)
}

function unsupportedReason(): string | null {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    return 'Only for Macs with Apple Silicon.'
  }

  if (Number(os.release().split('.')[0]) < MIN_DARWIN_MAJOR) {
    return 'Needs macOS 15 or later.'
  }

  return null
}

export async function isMlxEngineInstalled(): Promise<boolean> {
  return !isNil(await sizeOrNull(path.join(mlxEngineDir(), 'worker.py')))
}

export async function mlxEngineView(): Promise<MlxEngineView> {
  const reason = unsupportedReason()

  if (!isNil(reason)) {
    return { state: 'unsupported', version: MLX_ENGINE_VERSION, reason }
  }

  if (!isNil(task.state)) {
    return { state: task.state, version: MLX_ENGINE_VERSION, reason: task.error }
  }

  const isInstalled = await isMlxEngineInstalled()
  const state = isInstalled ? 'installed' : 'absent'

  return { state, version: MLX_ENGINE_VERSION, reason: null }
}

/** Returns at once. The view reports progress and failure. */
export function startMlxEngineInstall(onInstalled: () => void): void {
  const reason = unsupportedReason()

  if (!isNil(reason)) {
    throw new HttpError(400, reason)
  }

  if (task.state === 'installing') {
    return
  }

  task.state = 'installing'
  task.error = null

  void installEngine()
    .then(() => {
      task.state = null
      onInstalled()
    })
    .catch((error: unknown) => {
      task.state = 'failed'
      task.error = messageOf(error, 'Install failed')
      console.error('[mlx] engine install failed', task.error)
    })
}

export async function removeMlxEngine(): Promise<void> {
  if (task.state === 'installing') {
    throw new HttpError(409, 'The engine is being installed')
  }

  task.state = null
  await removeTreeIn({ root: ENGINES_DIR, dir: ENGINE_ROOT })
}

async function removeOldVersions(): Promise<void> {
  for (const name of await fs.readdir(ENGINE_ROOT)) {
    if (name !== MLX_ENGINE_VERSION) {
      await removeTreeIn({ root: ENGINES_DIR, dir: path.join(ENGINE_ROOT, name) })
    }
  }
}

async function installEngine(): Promise<void> {
  if (await isMlxEngineInstalled()) {
    return
  }

  const expected = await fs.readFile(BUNDLE_HASH_FILE, 'utf8').catch(() => {
    throw new Error('The engine bundle is missing. Build it with scripts/mlx/pack-bundle.sh.')
  })

  const digest = await hashFile(BUNDLE_FILE)

  if (digest.sha256Hex !== expected.trim()) {
    throw new Error('The engine bundle is damaged')
  }

  const temp = path.join(ENGINE_ROOT, `.tmp-${randomUUID()}`)

  await fs.mkdir(temp, { recursive: true, mode: 0o700 })

  try {
    // The archive is ours and its hash is checked. The system tar keeps folders and mode bits.
    await run('/usr/bin/tar', ['-xzf', BUNDLE_FILE, '-C', temp])
    await renameDir(temp, mlxEngineDir())
    await removeOldVersions()
  } catch (error) {
    await removeTreeIn({ root: ENGINES_DIR, dir: temp })

    throw error
  }
}
