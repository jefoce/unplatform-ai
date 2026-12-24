import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { MlxSpareBytes } from '@/core/mlx/bytes-left'
import { type MlxInstalledModel, MlxInstalledModelSchema } from '@/core/mlx/installed-model'

import { HttpError } from '../errors'
import { readJsonStrict, writeJsonAtomic } from '../fs/json-file'
import { removeTreeIn } from '../fs/remove-tree'
import { folderBytes, sizeOrNull } from '../models/store'
import { ENGINES_DIR } from '../paths'
import { withLock } from '../sync/lock'

/** Outside the versioned engine folder, so an engine update keeps the models. */
const MLX_MODELS_DIR = path.join(ENGINES_DIR, 'mlx-models')

function modelDir(id: string): string {
  return path.join(MLX_MODELS_DIR, id)
}

function manifestPath(id: string): string {
  return path.join(modelDir(id), 'model.json')
}

/** Folder the worker loads. It holds only files of the repo. */
export function modelFilesDir(id: string): string {
  return path.join(modelDir(id), 'files')
}

/** Repo paths come from outside, so one that leaves the folder is an error. */
export function modelFilePath(id: string, repoPath: string): string {
  const root = modelFilesDir(id)
  const file = path.resolve(root, repoPath)

  if (!file.startsWith(`${root}${path.sep}`)) {
    throw new HttpError(400, 'A file in the repo has an unsafe name')
  }

  return file
}

async function modelFolders(): Promise<string[]> {
  const entries = await fs.readdir(MLX_MODELS_DIR, { withFileTypes: true }).catch(() => {
    return []
  })

  return entries
    .filter((entry) => {
      return entry.isDirectory()
    })
    .map((entry) => {
      return entry.name
    })
}

export async function listInstalledModels(): Promise<MlxInstalledModel[]> {
  const ids = await modelFolders()
  const models = await Promise.all(ids.map(readInstalledModel))

  return models
    .filter((model) => {
      return !isNil(model)
    })
    .toSorted((a, b) => {
      return a.addedAt.localeCompare(b.addedAt)
    })
}

/** An unreadable manifest hides one model, not the list. */
async function readInstalledModel(id: string): Promise<MlxInstalledModel | null> {
  return readJsonStrict(manifestPath(id), MlxInstalledModelSchema).catch(() => {
    return null
  })
}

/** Files somebody put here before adding the model. The download goes on from them. */
export async function spareBytesById(): Promise<MlxSpareBytes> {
  const spare: Record<string, number> = {}

  for (const id of await modelFolders()) {
    if (isNil(await sizeOrNull(manifestPath(id)))) {
      spare[id] = await folderBytes(modelFilesDir(id))
    }
  }

  return spare
}

export async function requireInstalledModel(id: string): Promise<MlxInstalledModel> {
  const model = await readInstalledModel(id)

  if (isNil(model)) {
    throw new HttpError(404, 'Model not found')
  }

  return model
}

export async function createInstalledModel(model: MlxInstalledModel): Promise<void> {
  await withLock(`mlx-model:${model.id}`, async () => {
    if (!isNil(await readInstalledModel(model.id))) {
      throw new HttpError(409, 'This model is already in the list')
    }

    await fs.mkdir(modelFilesDir(model.id), { recursive: true, mode: 0o700 })
    await writeJsonAtomic({ file: manifestPath(model.id), data: model })
  })
}

type ModelPatch = Partial<
  Pick<
    MlxInstalledModel,
    | 'name'
    | 'icon'
    | 'installedAt'
    | 'presets'
    | 'resolutions'
    | 'settings'
    | 'loadBits'
    | 'base'
    | 'kind'
    | 'runtime'
  >
>

export async function patchInstalledModel(
  id: string,
  patch: ModelPatch,
): Promise<MlxInstalledModel> {
  return withLock(`mlx-model:${id}`, async () => {
    const model = { ...(await requireInstalledModel(id)), ...patch }

    await writeJsonAtomic({ file: manifestPath(id), data: model })

    return model
  })
}

export async function removeInstalledModel(id: string): Promise<void> {
  await withLock(`mlx-model:${id}`, async () => {
    await requireInstalledModel(id)
    await removeTreeIn({ root: MLX_MODELS_DIR, dir: modelDir(id) })
  })
}
