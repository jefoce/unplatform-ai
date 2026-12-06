import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { isNonEmptyString } from '@/core/guards'
import type { BuiltinModel } from '@/core/models/model-schema'

import { commitFile } from '../fs/atomic-file'
import { MODELS_DIR } from '../paths'
import { ModelError } from './errors'

const InstalledMarkerSchema = z.object({
  archiveSha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().positive(),
  license: z.string().min(1),
  installedAt: z.string().min(1),
})

export type InstalledMarker = z.infer<typeof InstalledMarkerSchema>

/**
 * Root of the installed model folders. The smoke run points it at a reduced set.
 */
export function modelsRoot(): string {
  const override = process.env.UNPLATFORM_MODELS_DIR?.trim()

  if (isNonEmptyString(override)) {
    return override
  }

  return MODELS_DIR
}

export function modelDir(model: BuiltinModel): string {
  return path.join(modelsRoot(), model.id)
}

export function modelMarkerPath(model: BuiltinModel): string {
  return path.join(modelDir(model), '.installed.json')
}

export function modelPartPath(model: BuiltinModel): string {
  return path.join(modelsRoot(), `${model.id}.tar.zst.part`)
}

export function totalModelBytes(model: BuiltinModel): number {
  return model.archiveBytes
}

export async function ensureModelsDir(): Promise<void> {
  await fs.mkdir(modelsRoot(), { recursive: true, mode: 0o700 })
}

export async function readInstalledMarker(model: BuiltinModel): Promise<InstalledMarker | null> {
  return readMarkerAt(modelDir(model))
}

export async function readMarkerAt(dir: string): Promise<InstalledMarker | null> {
  const raw = await fs
    .readFile(path.join(dir, '.installed.json'), 'utf8')
    .catch((error: unknown) => {
      if (isMissing(error)) {
        return null
      }

      throw error
    })

  if (isNil(raw)) {
    return null
  }

  try {
    const parsed = InstalledMarkerSchema.safeParse(JSON.parse(raw))

    if (!parsed.success) {
      return null
    }

    return parsed.data
  } catch {
    return null
  }
}

export async function isModelInstalled(model: BuiltinModel): Promise<boolean> {
  const marker = await readInstalledMarker(model)

  if (isNil(marker)) {
    return false
  }

  return marker.archiveSha256 === model.archiveSha256 && marker.bytes === model.archiveBytes
}

export async function isModelOutdated(model: BuiltinModel): Promise<boolean> {
  const marker = await readInstalledMarker(model)

  if (isNil(marker)) {
    return false
  }

  return marker.archiveSha256 !== model.archiveSha256 || marker.bytes !== model.archiveBytes
}

export async function modelBytesOnDisk(model: BuiltinModel): Promise<number> {
  const part = await sizeOrNull(modelPartPath(model))
  const folder = await folderBytes(modelDir(model))

  return (part ?? 0) + folder
}

export async function modelPartBytes(model: BuiltinModel): Promise<number> {
  return (await sizeOrNull(modelPartPath(model))) ?? 0
}

interface WriteInstalledMarkerParams {
  model: BuiltinModel
  dir: string
  installedAt?: string
}

export async function writeInstalledMarker(params: WriteInstalledMarkerParams): Promise<void> {
  const { model, dir } = params

  const marker = {
    archiveSha256: model.archiveSha256,
    bytes: model.archiveBytes,
    license: model.license,
    installedAt: params.installedAt ?? new Date().toISOString(),
  }

  const target = path.join(dir, '.installed.json')
  const temp = `${target}.tmp`

  await fs.writeFile(temp, `${JSON.stringify(marker)}\n`, { mode: 0o600 })
  await commitFile({ temp, target })
}

export async function deleteModelFiles(model: BuiltinModel): Promise<void> {
  const dir = modelDir(model)

  assertInsideModels(dir)
  await removeTree(dir)
  await unlinkIfPresent(modelPartPath(model))
}

export async function modelFileNames(model: BuiltinModel): Promise<string[]> {
  const entries = await fs.readdir(modelDir(model), { withFileTypes: true }).catch(() => {
    return []
  })

  return entries
    .filter((entry) => {
      return entry.isFile() && !entry.isSymbolicLink() && !entry.name.startsWith('.')
    })
    .map((entry) => {
      return entry.name
    })
}

interface FindModelFilePathParams {
  model: BuiltinModel
  prefix?: string
  suffix?: string
}

/**
 * Resolves one extracted model file by its name parts.
 * The archive layout is not in the manifest, so the installed dir is scanned.
 */
export async function findModelFilePath(params: FindModelFilePathParams): Promise<string> {
  const { model, prefix, suffix } = params
  const names = await modelFileNames(model)

  const name = names.find((candidate) => {
    return (
      (isNil(prefix) || candidate.startsWith(prefix)) &&
      (isNil(suffix) || candidate.endsWith(suffix))
    )
  })

  if (isNil(name)) {
    throw new ModelError('file', `Model ${model.id} is missing an installed file`)
  }

  return modelFilePath({ model, name })
}

interface ModelFilePathParams {
  model: BuiltinModel
  name: string
}

export function modelFilePath(params: ModelFilePathParams): string {
  const { model, name } = params

  if (name !== path.basename(name)) {
    throw new ModelError('file', `Model file name must stay flat: ${name}`)
  }

  return path.join(modelDir(model), name)
}

export async function sizeOrNull(file: string): Promise<number | null> {
  const stats = await fs.stat(file).catch(() => {
    return null
  })

  if (isNil(stats) || !stats.isFile()) {
    return null
  }

  return stats.size
}

export async function unlinkIfPresent(file: string): Promise<void> {
  await fs.unlink(file).catch((error: unknown) => {
    if (!isMissing(error)) {
      throw error
    }
  })
}

export async function folderBytes(dir: string): Promise<number> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    return []
  })

  let bytes = 0

  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      continue
    }

    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      bytes += await folderBytes(full)
      continue
    }

    if (entry.isFile()) {
      const stats = await fs.stat(full)

      bytes += stats.size
    }
  }

  return bytes
}

/**
 * Removes a model tree without a recursive rm.
 * Symlinks are unlinked, never followed.
 */
export async function removeTree(dir: string): Promise<void> {
  assertInsideModels(dir)

  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    return []
  })

  for (const entry of entries) {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      await removeTree(full)
      continue
    }

    await fs.unlink(full).catch((error: unknown) => {
      if (!isMissing(error)) {
        throw error
      }
    })
  }

  await fs.rmdir(dir).catch((error: unknown) => {
    if (!isMissing(error)) {
      throw error
    }
  })
}

function assertInsideModels(dir: string): void {
  const relative = path.relative(modelsRoot(), dir)

  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new ModelError('file', 'Model path left the models folder')
  }
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}
