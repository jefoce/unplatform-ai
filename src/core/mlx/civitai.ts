import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { Dict } from '../utility-types'

const HOSTS = new Set(['civitai.com', 'www.civitai.com', 'civitai.red', 'www.civitai.red'])
const NUMBER = /^[1-9]\d{0,9}$/

/** `civitai:123` or `civitai:123@456`. Also the end of Civitai's own `urn:air` ids. */
const ID_PATTERN = /(?:^|:)civitai:(\d+)(?:@(\d+))?$/
const REPO_PREFIX = 'civitai:'

export interface CivitaiLink {
  modelId: string

  /** Null when the link names only the model. */
  versionId: string | null
}

/** Reads a pasted Civitai model link. Only its numbers are used, never its host. */
export function parseCivitaiLink(text: string): CivitaiLink | null {
  const trimmed = text.trim()
  const id = ID_PATTERN.exec(trimmed)

  if (!isNil(id)) {
    return linkOf(id[1], id[2])
  }

  const url = urlOf(trimmed)

  if (isNil(url) || url.protocol !== 'https:' || !HOSTS.has(url.hostname)) {
    return null
  }

  const [, section, modelId] = url.pathname.split('/')

  if (section !== 'models') {
    return null
  }

  return linkOf(modelId, url.searchParams.get('modelVersionId'))
}

function linkOf(modelId?: string, versionId?: string | null): CivitaiLink | null {
  if (isNil(modelId) || !NUMBER.test(modelId)) {
    return null
  }

  if (isNil(versionId) || !NUMBER.test(versionId)) {
    return { modelId, versionId: null }
  }

  return { modelId, versionId }
}

function urlOf(text: string): URL | null {
  const hasScheme = text.includes('://')
  const address = hasScheme ? text : `https://${text}`

  if (!URL.canParse(address)) {
    return null
  }

  return new URL(address)
}

/** Civitai models share the `repoId` field with Hugging Face, where no name holds a colon. */
export function civitaiRepoId(modelId: string): string {
  return `${REPO_PREFIX}${modelId}`
}

export function isCivitaiRepo(repoId: string): boolean {
  return repoId.startsWith(REPO_PREFIX)
}

/** Where a model came from, for people. */
export function repoLabelOf(repoId: string): string {
  if (isCivitaiRepo(repoId)) {
    return 'Civitai'
  }

  return repoId
}

export function civitaiPageUrl(repoId: string, versionId: string): string {
  return `https://civitai.com/models/${repoId.slice(REPO_PREFIX.length)}?modelVersionId=${versionId}`
}

const HashesSchema = z.object({ SHA256: z.string().optional() })

const FileSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  sizeKB: z.number().positive(),
  type: z.string(),
  hashes: HashesSchema.nullish(),
})

const VersionSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  baseModel: z.string().nullish(),
  trainedWords: z.array(z.string()).nullish(),

  /** `Generation` means the file only runs on their site. */
  usageControl: z.string().nullish(),
  files: z.array(FileSchema).nullish(),
})

/** Only the fields the app reads. */
export const CivitaiModelSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  type: z.string(),
  allowCommercialUse: z.union([z.array(z.string()), z.string()]).nullish(),
  modelVersions: z.array(VersionSchema),
})

export type CivitaiModel = z.infer<typeof CivitaiModelSchema>

export type CivitaiVersion = z.infer<typeof VersionSchema>

const FLUX_1 = ['black-forest-labs/flux.1-dev', 'black-forest-labs/flux.1-krea-dev']
const KLEIN_9B = ['black-forest-labs/flux.2-klein-9b', 'black-forest-labs/flux.2-klein-9b-kv']
const KLEIN_4B = ['black-forest-labs/flux.2-klein-4b', 'black-forest-labs/flux.2-klein-base-4b']

const KLEIN_3 = [
  'black-forest-labs/flux-3-image-klein',
  'black-forest-labs/flux-3-image-klein-base',
]

const KREA_2 = ['krea/krea-2-raw', 'krea/krea-2-turbo']
const Z_IMAGE = ['tongyi-mai/z-image', 'tongyi-mai/z-image-turbo']

const QWEN = [
  'qwen/qwen-image',
  'qwen/qwen-image-2512',
  'qwen/qwen-image-edit',
  'qwen/qwen-image-edit-2509',
  'qwen/qwen-image-edit-2511',
]

/** Civitai's "Base Model" labels, in lower case, and the original models each one fits. */
const CIVITAI_BASES: Readonly<Dict<readonly string[]>> = {
  'flux.1 d': FLUX_1,
  'flux.1 krea': FLUX_1,
  'flux.1 s': ['black-forest-labs/flux.1-schnell'],
  'flux.1 kontext': ['black-forest-labs/flux.1-kontext-dev'],
  'flux.2 klein 4b': KLEIN_4B,
  'flux.2 klein 4b-base': KLEIN_4B,
  'flux.2 klein 9b': [...KLEIN_9B, 'black-forest-labs/flux.2-klein-base-9b'],
  'flux.2 klein 9b-base': [...KLEIN_9B, 'black-forest-labs/flux.2-klein-base-9b'],
  'flux.3 klein': KLEIN_3,
  'flux.3 klein-base': KLEIN_3,
  'krea 2': KREA_2,
  'krea 2 turbo': KREA_2,
  qwen: QWEN,
  'qwen 2.1': ['qwen/qwen-image-2.1', 'qwen/qwen-image-2.1-turbo'],
  zimagebase: Z_IMAGE,
  zimageturbo: Z_IMAGE,
  ernie: ['baidu/ernie-image', 'baidu/ernie-image-turbo'],
  'moss image': ['openmoss-team/moss-image-base', 'openmoss-team/moss-image-sft'],
  anima: ['circlestone-labs/anima'],
  'ideogram 4.0': ['ideogram-ai/ideogram-4-fp8'],
  'fibo 2.0': ['briaai/fibo-2.0-dev', 'briaai/fibo-2.0-edit-turbo'],
  // LoRAs of LTX-2 and 2.3 fit every layer of 2.5. Camera, style and realism ones were tried on it.
  'ltxv 2.5': ['lightricks/ltx-2.5'],
  'ltxv 2.3': ['lightricks/ltx-2.5'],
  ltxv2: ['lightricks/ltx-2.5'],
  'minimax h3': ['minimaxai/minimax-h3'],
}

/** Whether Civitai lists the version for this original model. */
export function fitsCivitaiBase(label: string | null | undefined, base: string): boolean {
  return CIVITAI_BASES[(label ?? '').toLowerCase()]?.includes(base.toLowerCase()) ?? false
}
