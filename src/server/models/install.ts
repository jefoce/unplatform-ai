import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import type { BuiltinModel } from '@/core/models/model-schema'

import { renamePath } from '../fs/atomic-file'
import { hashFile } from '../storage/hash'
import { extractArchive } from './archive'
import { ModelError } from './errors'
import { modelDir, removeTree, sizeOrNull, unlinkIfPresent, writeInstalledMarker } from './store'

interface InstallModelParams {
  model: BuiltinModel
  archivePath: string
  signal?: AbortSignal
}

/**
 * Verifies the downloaded archive, extracts it beside the target, then renames it in.
 * The archive is deleted only after the marker and the model files are in place.
 */
export async function installModel(params: InstallModelParams): Promise<void> {
  const { model, archivePath } = params

  throwIfCancelled(params.signal)
  await verifyArchive({ model, archivePath })

  const target = modelDir(model)
  const tempDir = path.join(path.dirname(target), `.${model.id}.tmp-${randomUUID()}`)

  try {
    await extractArchive({ archivePath, destDir: tempDir, extractedBytes: model.extractedBytes })
    await writeInstalledMarker({ model, dir: tempDir })
    throwIfCancelled(params.signal)
    await replaceModelDir({ model, tempDir })
  } catch (error) {
    await removeTree(tempDir).catch(() => {})

    throw error
  }

  await unlinkIfPresent(archivePath)
}

interface VerifyArchiveParams {
  model: BuiltinModel
  archivePath: string
}

async function verifyArchive(params: VerifyArchiveParams): Promise<void> {
  const { model, archivePath } = params
  const size = await sizeOrNull(archivePath)

  if (size !== model.archiveBytes) {
    throw new ModelError(
      'network',
      `Incomplete download for ${model.id} (${size ?? 0} of ${model.archiveBytes} bytes)`,
    )
  }

  const digest = await hashFile(archivePath)

  if (digest.sha256Hex !== model.archiveSha256) {
    await unlinkIfPresent(archivePath)

    throw new ModelError('checksum', `Checksum mismatch for ${model.id}`)
  }
}

interface ReplaceModelDirParams {
  model: BuiltinModel
  tempDir: string
}

async function replaceModelDir(params: ReplaceModelDirParams): Promise<void> {
  const { model, tempDir } = params
  const target = modelDir(model)

  if (!(await exists(target))) {
    await renamePath(tempDir, target)

    return
  }

  const backup = path.join(path.dirname(target), `.${model.id}.old-${randomUUID()}`)

  await renamePath(target, backup)

  try {
    await renamePath(tempDir, target)
  } catch (error) {
    await renamePath(backup, target)

    throw error
  }

  await removeTree(backup)
}

function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw new Error('Download cancelled')
  }
}

async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}
