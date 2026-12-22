import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { type MlxInstalledModel, MlxInstalledModelSchema } from '@/core/mlx/installed-model'
import { type MlxVariant, parseVariantId } from '@/core/mlx/model-variant'

import { HttpError } from '../errors'
import { readJsonStrict, writeJsonAtomic } from '../fs/json-file'
import { removeTreeIn } from '../fs/remove-tree'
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

export async function listInstalledModels(): Promise<MlxInstalledModel[]> {
  const entries = await fs.readdir(MLX_MODELS_DIR, { withFileTypes: true }).catch(() => {
    return []
  })

  const models = await Promise.all(
    entries
      .filter((entry) => {
        return entry.isDirectory()
      })
      .map((entry) => {
        return readInstalledModel(entry.name)
      }),
  )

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

export async function requireInstalledModel(id: string): Promise<MlxInstalledModel> {
  const model = await readInstalledModel(id)

  if (isNil(model)) {
    throw new HttpError(404, 'Model not found')
  }

  return model
}

/** The model and preset behind one picker entry. */
export async function requireVariant(id: string): Promise<MlxVariant> {
  const { modelId, presetId } = parseVariantId(id)
  const model = await requireInstalledModel(modelId)

  if (isNil(presetId)) {
    return { model, preset: null }
  }

  const preset = model.presets.find((item) => {
    return item.id === presetId
  })

  if (isNil(preset)) {
    throw new HttpError(404, 'Preset not found')
  }

  return { model, preset }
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

type ModelPatch = Partial<Pick<MlxInstalledModel, 'name' | 'icon' | 'installedAt' | 'presets'>>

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
