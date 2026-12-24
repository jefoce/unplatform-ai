import 'server-only'

import { isEmpty, isNil, pick } from 'lodash-es'

import type { MlxAddBody, MlxAddLoraBody, MlxLoraFile } from '@/core/api/mlx'
import { onlyInBundle } from '@/core/mlx/bundles'
import type { MlxRepoCheck } from '@/core/mlx/check-types'
import { civitaiRepoId, isCivitaiRepo, parseCivitaiLink } from '@/core/mlx/civitai'
import { loraIdOf, modelIdOf } from '@/core/mlx/installed-id'
import {
  type InstalledLora,
  type MlxInstalledModel,
  UNKNOWN_BASE,
} from '@/core/mlx/installed-model'
import { popularLoraOf } from '@/core/mlx/lora-recipes'
import type { MlxModelKind, MlxRuntime } from '@/core/mlx/mlx-layouts'
import { firstSettingsOf, isRunnableBase, modelPresetOf } from '@/core/mlx/model-options'
import type { RepoFile } from '@/core/mlx/repo-facts'
import { parseRepoLink, type RepoLink } from '@/core/mlx/repo-link'

import { HttpError } from '../errors'
import { checkMlxLink } from './check-link'
import { bundleText, readLoraPage } from './check-lora'
import { assertCivitaiAccess } from './civitai'
import {
  createInstalledModel,
  listInstalledModels,
  requireInstalledModel,
} from './installed-models'
import { startModelDownload } from './model-download'
import { handleInstalled } from './picker-sync'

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

const LORA_FIELDS = [
  'scale',
  'steps',
  'guidance',
  'scheduler',
  'sigmas',
  'trigger',
  'role',
  'isRenoised',
  'minSigma',
] as const

const PLAIN_LORA = {
  scale: 1,
  steps: null,
  guidance: null,
  scheduler: null,
  sigmas: null,
  role: null,
  isRenoised: false,
  minSigma: null,
}

/** Returns the id of the new model. */
export async function addMlxModel(body: MlxAddBody): Promise<string> {
  assertLicense(body.hasAcceptedLicense)

  const link = requireLink(body.link)
  const check = await checkMlxLink({ repoId: link.repoId, revision: body.revision })

  if (!isNil(check.installedAs)) {
    throw new HttpError(409, `You already have these files, as ${check.installedAs}`)
  }

  const id = modelIdOf(check.repoId)

  await startAdd({
    ...sourceOf(check, body.runAs),
    id,
    repoId: check.repoId,
    revision: body.revision,
    name: body.name,
    icon: body.icon,
    licenseName: check.license?.name ?? check.license?.id ?? null,
    lora: null,
  })

  return id
}

/** Adds what the user picked. Parts of a bundle are refused here and come through `addLoraFile`. */
export async function addMlxLora(modelId: string, body: MlxAddLoraBody): Promise<void> {
  const { base } = await requireInstalledModel(modelId)

  const bundle = onlyInBundle({ base, repoId: body.link, label: body.path })

  if (!isNil(bundle)) {
    throw new HttpError(400, bundleText(bundle))
  }

  await addLoraFile(modelId, body)
}

/** A LoRA is a download of one file, tied to the original model it changes. */
export async function addLoraFile(modelId: string, body: MlxAddLoraBody): Promise<void> {
  assertLicense(body.hasAcceptedLicense)

  const model = await requireInstalledModel(modelId)

  if (modelPresetOf(model.base)?.hasLoras !== true) {
    throw new HttpError(400, 'This model does not take LoRAs')
  }

  const link = pinnedLinkOf(body)
  const check = await readLoraPage({ link, base: model.base })

  const file = check.files.find((item) => {
    return item.path === body.path && item.revision === body.revision
  })

  if (isNil(file)) {
    throw new HttpError(400, 'The page has no such file')
  }

  await assertNewFile(file, model.base)

  if (isCivitaiRepo(check.repoId)) {
    await assertCivitaiAccess({ versionId: file.revision, path: file.path })
  }

  await startAdd({
    id: loraIdOf(check.repoId, file.path),
    repoId: check.repoId,
    revision: body.revision,
    layoutId: 'lora',
    runtime: model.runtime,
    base: model.base,
    kind: model.kind,
    name: body.name,
    icon: model.icon,
    files: [pick(file, ['path', 'bytes', 'sha256'])],
    licenseName: check.license.name ?? check.license.id,
    isUnverified: false,
    lora: loraOf({ repoId: check.repoId, file, base: model.base }),
  })
}

/** The same file is often on both sites, under other names. */
async function assertNewFile(file: MlxLoraFile, base: string): Promise<void> {
  const installed = await listInstalledModels()

  const same = installed.find((item) => {
    return item.lora?.base === base && !isNil(file.sha256) && item.files[0]?.sha256 === file.sha256
  })

  if (!isNil(same)) {
    throw new HttpError(409, `You already have this file, as ${same.name}`)
  }
}

interface LoraSource {
  repoId: string
  file: MlxLoraFile
  base: string
}

/** The version the window showed, even when the page has a newer one by now. */
function pinnedLinkOf(body: MlxAddLoraBody): string {
  const civitai = parseCivitaiLink(body.link)

  if (!isNil(civitai)) {
    return `${civitaiRepoId(civitai.modelId)}@${body.revision}`
  }

  return `https://huggingface.co/${requireLink(body.link).repoId}/tree/${body.revision}`
}

/** What a documented LoRA needs. Any other one runs with the model's own settings. */
function loraOf(source: LoraSource): InstalledLora {
  const { base, file } = source
  const known = popularLoraOf(source.repoId, file.path)

  if (isNil(known)) {
    return { ...PLAIN_LORA, base, trigger: file.trigger }
  }

  return { base, ...pick(known, LORA_FIELDS) }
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
    settings: firstSettingsOf(params.repoId, params.base),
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

/** LTX has its own runtime. The others come from MLX-Gen. */
function videoRuntimeOf(base: string): MlxRuntime {
  if (/ltx/i.test(base)) {
    return 'ltx-2-mlx'
  }

  return 'mlx-gen'
}

/** Runtime and kind that go with the original model a user names. */
export function runtimeOf(runAs: string | null): RunTarget {
  const base = runAs ?? UNKNOWN_BASE

  if (base !== UNKNOWN_BASE && !isRunnableBase(base)) {
    throw new HttpError(400, 'The engine has no such model')
  }

  if (modelPresetOf(base)?.kind === 'video') {
    return { base, kind: 'video', runtime: videoRuntimeOf(base) }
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

export function assertLicense(hasAccepted: boolean): void {
  if (!hasAccepted) {
    throw new HttpError(400, 'Confirm that you read the license first')
  }
}
