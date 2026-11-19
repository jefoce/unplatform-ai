import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { type BuiltinModel, type ModelFile, modelFileName } from '@/core/models/model-schema'

import { MODELS_DIR } from '../paths'

export function modelRevisionDir(model: BuiltinModel): string {
  return path.join(MODELS_DIR, model.id, model.revision)
}

interface ModelFileParams {
  model: BuiltinModel
  file: ModelFile
}

export function modelFilePath(params: ModelFileParams): string {
  const { model, file } = params

  return path.join(modelRevisionDir(model), modelFileName(file.path))
}

export function partFilePath(file: string): string {
  return `${file}.part`
}

export function totalModelBytes(model: BuiltinModel): number {
  return model.files.reduce((sum, file) => {
    return sum + file.bytes
  }, 0)
}

/**
 * Null when the path is missing.
 * Every other stat error stays loud.
 */
export async function sizeOrNull(file: string): Promise<number | null> {
  try {
    const stats = await fs.stat(file)

    return stats.size
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }

    throw error
  }
}

export async function unlinkIfPresent(file: string): Promise<void> {
  try {
    await fs.unlink(file)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error
    }
  }
}

export async function isModelInstalled(model: BuiltinModel): Promise<boolean> {
  for (const file of model.files) {
    const size = await sizeOrNull(modelFilePath({ model, file }))

    if (size !== file.bytes) {
      return false
    }
  }

  return true
}

export async function modelBytesOnDisk(model: BuiltinModel): Promise<number> {
  let bytes = 0

  for (const file of model.files) {
    const target = modelFilePath({ model, file })
    const done = await sizeOrNull(target)

    if (!isNil(done)) {
      bytes += done
      continue
    }

    bytes += (await sizeOrNull(partFilePath(target))) ?? 0
  }

  return bytes
}

export async function ensureModelRevisionDir(model: BuiltinModel): Promise<string> {
  const dir = modelRevisionDir(model)

  await fs.mkdir(dir, { recursive: true, mode: 0o700 })

  return dir
}

/**
 * Removes the pinned revision and the model folder when empty.
 * Never recurses, so a stray folder stays untouched.
 */
export async function deleteModelFiles(model: BuiltinModel): Promise<void> {
  const revisionDir = modelRevisionDir(model)

  for (const file of model.files) {
    const target = modelFilePath({ model, file })

    await unlinkIfPresent(target)
    await unlinkIfPresent(partFilePath(target))
  }

  await removeEmptyDir(revisionDir)
  await removeEmptyDir(path.dirname(revisionDir))
}

async function removeEmptyDir(dir: string): Promise<void> {
  try {
    await fs.rmdir(dir)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code

    if (code !== 'ENOENT' && code !== 'ENOTEMPTY') {
      throw error
    }
  }
}
