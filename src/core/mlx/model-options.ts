import { isNil } from 'lodash-es'

import type { Dict } from '../utility-types'

/** `referenceMax` is the images one run takes. An edit model has nothing to do without one. */
export interface MlxModelOptions {
  referenceMax: number
  needsReference: boolean
}

const TEXT_ONLY: MlxModelOptions = { referenceMax: 0, needsReference: false }
const EDIT_ONLY: MlxModelOptions = { referenceMax: 1, needsReference: true }
const MULTI_EDIT_ONLY: MlxModelOptions = { referenceMax: 3, needsReference: true }
const MULTI_EDIT: MlxModelOptions = { referenceMax: 4, needsReference: false }

/**
 * Image models scripts/mlx/runner_mflux.py can run, by original model in lower case.
 * A test compares both lists. The reference limits are ours, not the models'.
 */
const MODEL_OPTIONS: Readonly<Dict<MlxModelOptions>> = {
  'baidu/ernie-image': TEXT_ONLY,
  'baidu/ernie-image-turbo': TEXT_ONLY,
  'black-forest-labs/flux-3-image-klein': MULTI_EDIT,
  'black-forest-labs/flux-3-image-klein-base': MULTI_EDIT,
  'black-forest-labs/flux.1-dev': TEXT_ONLY,
  'black-forest-labs/flux.1-kontext-dev': EDIT_ONLY,
  'black-forest-labs/flux.1-krea-dev': TEXT_ONLY,
  'black-forest-labs/flux.1-schnell': TEXT_ONLY,
  'black-forest-labs/flux.2-klein-4b': MULTI_EDIT,
  'black-forest-labs/flux.2-klein-9b': MULTI_EDIT,
  'black-forest-labs/flux.2-klein-9b-kv': MULTI_EDIT,
  'black-forest-labs/flux.2-klein-base-4b': MULTI_EDIT,
  'black-forest-labs/flux.2-klein-base-9b': MULTI_EDIT,
  'boogu/boogu-image-0.1-turbo': TEXT_ONLY,
  'briaai/fibo': TEXT_ONLY,
  'briaai/fibo-2.0-dev': TEXT_ONLY,
  'briaai/fibo-2.0-edit-turbo': MULTI_EDIT_ONLY,
  'briaai/fibo-lite': TEXT_ONLY,
  'circlestone-labs/anima': TEXT_ONLY,
  'comfy-org/lens': TEXT_ONLY,
  'ideogram-ai/ideogram-4-fp8': TEXT_ONLY,
  'ideogram-ai/ideogram-4.6-dev': MULTI_EDIT,
  'inclusionai/ming-image-0.1-design': TEXT_ONLY,
  'krea/krea-2-raw': TEXT_ONLY,
  'krea/krea-2-turbo': TEXT_ONLY,
  'openmoss-team/moss-image-base': TEXT_ONLY,
  'openmoss-team/moss-image-sft': TEXT_ONLY,
  'qwen/qwen-image': TEXT_ONLY,
  'qwen/qwen-image-2.1': MULTI_EDIT,
  'qwen/qwen-image-2.1-turbo': MULTI_EDIT,
  'qwen/qwen-image-2512': TEXT_ONLY,
  'qwen/qwen-image-edit': MULTI_EDIT_ONLY,
  'qwen/qwen-image-edit-2509': MULTI_EDIT_ONLY,
  'qwen/qwen-image-edit-2511': MULTI_EDIT_ONLY,
  'sensenova/sensenova-u1.5-8b-mot': TEXT_ONLY,
  'speridlabs/iris-3b': TEXT_ONLY,
  'tongyi-mai/z-image': TEXT_ONLY,
  'tongyi-mai/z-image-turbo': TEXT_ONLY,
}

/**
 * Models that make a real 4K image. Ideogram 4.6 draws it in one pass. The others need a second
 * pass that starts from an image, and their mflux 0.25.0 class takes one.
 */
const LARGE_BASES = new Set([
  'baidu/ernie-image',
  'baidu/ernie-image-turbo',
  'black-forest-labs/flux.1-dev',
  'black-forest-labs/flux.1-krea-dev',
  'black-forest-labs/flux.1-schnell',
  'black-forest-labs/flux.2-klein-4b',
  'black-forest-labs/flux.2-klein-9b',
  'black-forest-labs/flux.2-klein-9b-kv',
  'black-forest-labs/flux.2-klein-base-4b',
  'black-forest-labs/flux.2-klein-base-9b',
  'briaai/fibo',
  'briaai/fibo-lite',
  'ideogram-ai/ideogram-4.6-dev',
  'krea/krea-2-raw',
  'krea/krea-2-turbo',
  'qwen/qwen-image',
  'qwen/qwen-image-2.1',
  'qwen/qwen-image-2.1-turbo',
  'qwen/qwen-image-2512',
  'tongyi-mai/z-image',
  'tongyi-mai/z-image-turbo',
])

/** Video models with a runner. They take one start image, and need none. */
const VIDEO_BASES = new Set(['lightricks/ltx-2.5'])

export const RUNNABLE_BASES = Object.keys(MODEL_OPTIONS)

export function isRunnableBase(base: string): boolean {
  return !isNil(modelOptionsOf(base)) || VIDEO_BASES.has(base.toLowerCase())
}

export function canMakeLargeImages(base: string): boolean {
  return LARGE_BASES.has(base.toLowerCase())
}

/** Null for anything but an image model with a runner. */
export function modelOptionsOf(base: string): MlxModelOptions | null {
  return MODEL_OPTIONS[base.toLowerCase()] ?? null
}

/** First named original model that has a runner. */
export function runnableBase(names: readonly string[]): string | null {
  return (
    names.find((name) => {
      return isRunnableBase(name)
    }) ?? null
  )
}
