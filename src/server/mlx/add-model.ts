import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { MlxAddBody, MlxAddLoraBody } from '@/core/api/mlx'
import type { MlxRepoCheck } from '@/core/mlx/check-types'
import {
  type InstalledLora,
  type MlxInstalledModel,
  UNKNOWN_BASE,
} from '@/core/mlx/installed-model'
import { recipeOf } from '@/core/mlx/lora-recipes'
import type { MlxModelKind, MlxRuntime } from '@/core/mlx/mlx-layouts'
import { isRunnableBase, modelPresetOf } from '@/core/mlx/model-options'
import type { RepoFile } from '@/core/mlx/repo-facts'
import { parseRepoLink, type RepoLink } from '@/core/mlx/repo-link'
import { NO_SETTINGS } from '@/core/mlx/run-settings'

import { HttpError } from '../errors'
import { checkMlxLink } from './check-link'
import { checkMlxLora } from './check-lora'
import { createInstalledModel, requireInstalledModel } from './installed-models'
import { startModelDownload } from './model-download'
import { handleInstalled } from './picker-sync'

const ID_MAX = 60

type NewModel = Omit<
  MlxInstalledModel,
  | 'acceptedLicenseAt'
  | 'addedAt'
  | 'installedAt'
  | 'presets'
  | 'resolutions'
  | 'settings'
  | 'loadBits'
>

export async function addMlxModel(body: MlxAddBody): Promise<void> {
  assertLicense(body.hasAcceptedLicense)

  const link = requireLink(body.link)
  const check = await checkMlxLink({ repoId: link.repoId, revision: body.revision })

  if (!isNil(check.installedAs)) {
    throw new HttpError(409, `You already have these files, as ${check.installedAs}`)
  }

  await startAdd({
    ...sourceOf(check, body.runAs),
    id: idOf(check.repoId),
    repoId: check.repoId,
    revision: body.revision,
    name: body.name,
    icon: body.icon,
    licenseName: check.license?.name ?? check.license?.id ?? null,
    lora: null,
  })
}

/** A LoRA is a download of one file, tied to the original model it changes. */
export async function addMlxLora(modelId: string, body: MlxAddLoraBody): Promise<void> {
  assertLicense(body.hasAcceptedLicense)

  const model = await requireInstalledModel(modelId)

  if (modelPresetOf(model.base)?.hasLoras !== true) {
    throw new HttpError(400, 'This model does not take LoRAs')
  }

  const link = requireLink(body.link)
  const check = await checkMlxLora({ repoId: link.repoId, revision: body.revision })

  const file = check.files.find((item) => {
    return item.path === body.path
  })

  if (isNil(file)) {
    throw new HttpError(400, 'The repo has no such file')
  }

  await startAdd({
    id: idOf(`${check.repoId}-${file.path.replace(/\.safetensors$/, '')}`),
    repoId: check.repoId,
    revision: body.revision,
    layoutId: 'lora',
    runtime: model.runtime,
    base: model.base,
    kind: model.kind,
    name: body.name,
    icon: model.icon,
    files: [file],
    licenseName: check.license.name ?? check.license.id,
    isUnverified: false,
    lora: loraOf({ repoId: check.repoId, path: file.path, base: model.base }),
  })
}

interface LoraSource {
  repoId: string
  path: string
  base: string
}

/** What a documented LoRA needs. Any other one runs with the model's own settings. */
function loraOf(source: LoraSource): InstalledLora {
  const { base } = source
  const recipe = recipeOf(source.repoId, source.path)

  if (isNil(recipe)) {
    return { base, scale: 1, steps: null, guidance: null, scheduler: null }
  }

  const { scale, steps, guidance, scheduler } = recipe

  return { base, scale, steps, guidance, scheduler }
}

async function startAdd(params: NewModel): Promise<void> {
  const now = new Date().toISOString()

  const model: MlxInstalledModel = {
    ...params,
    acceptedLicenseAt: now,
    addedAt: now,
    installedAt: null,
    presets: [],
    resolutions: [],
    settings: NO_SETTINGS,
    loadBits: null,
  }

  await createInstalledModel(model)
  startModelDownload(model, handleInstalled)
}

interface ModelSource {
  layoutId: string
  runtime: MlxRuntime
  base: string
  kind: MlxModelKind
  files: RepoFile[]
  isUnverified: boolean
}

/** A proven repo as the check found it, any other one the way the user chose. */
function sourceOf(check: MlxRepoCheck, runAs: string | null): ModelSource {
  const { match, fallback } = check

  if (check.result !== 'unsupported' && match?.isRunnable === true) {
    const { layoutId, runtime, base, kind, files } = match

    return { layoutId, runtime, base, kind, files: [...files], isUnverified: false }
  }

  if (isNil(fallback) || isEmpty(fallback.files)) {
    throw new HttpError(400, check.reason ?? 'The repo has no model weights')
  }

  return { ...runtimeOf(runAs), layoutId: 'custom', files: [...fallback.files], isUnverified: true }
}

type RunTarget = Pick<MlxInstalledModel, 'base' | 'kind' | 'runtime'>

/** Runtime and kind that go with the original model a user names. */
export function runtimeOf(runAs: string | null): RunTarget {
  const base = runAs ?? UNKNOWN_BASE

  if (base !== UNKNOWN_BASE && !isRunnableBase(base)) {
    throw new HttpError(400, 'The engine has no such model')
  }

  if (modelPresetOf(base)?.kind === 'video') {
    return { base, kind: 'video', runtime: 'ltx-2-mlx' }
  }

  return { base, kind: 'image', runtime: 'mflux' }
}

function requireLink(text: string): RepoLink {
  const link = parseRepoLink(text)

  if (isNil(link)) {
    throw new HttpError(400, 'Paste a Hugging Face model link')
  }

  return link
}

function assertLicense(hasAccepted: boolean): void {
  if (!hasAccepted) {
    throw new HttpError(400, 'Confirm that you read the license first')
  }
}

/** `owner/Name-4bit` as an id that is safe in a path and in the protocol. */
function idOf(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
    .slice(0, ID_MAX)
}
