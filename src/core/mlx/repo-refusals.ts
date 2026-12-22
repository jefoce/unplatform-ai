import { isEmpty, isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import { baseModelLayout } from './base-models'
import type { MlxRefusal } from './check-types'
import { LTX_LAYOUT_ID, MLX_LAYOUTS, type MlxLayout } from './mlx-layouts'
import {
  claimsMlx,
  hasFile,
  hasTensor,
  isMfluxHeader,
  isMlxHeader,
  MLX_LIBRARIES,
} from './repo-evidence'
import type { RepoFacts } from './repo-facts'

const MEDIA_TASKS = [
  'text-to-image',
  'image-to-image',
  'image-text-to-image',
  'text-to-video',
  'image-to-video',
  'image-text-to-video',
  'video-to-video',
  'text-to-speech',
  'text-to-audio',
] as const

const CONTROL_REASON =
  'This model needs a mask, pose or depth input, which the app does not offer for local models yet.'

export interface Refusal {
  refusal: MlxRefusal
  reason: string
}

export function refuseFormat(facts: RepoFacts): Refusal | null {
  const hasWeights = hasFile(facts, /\.safetensors$/)

  if (!hasWeights) {
    return { refusal: 'no-weights', reason: noWeightsReason(facts) }
  }

  const isProven = facts.headers.some(isMlxHeader)

  const isTorch = facts.headers.some((header) => {
    return header.metadata.format === 'pt'
  })

  if (!isProven && (isTorch || !claimsMlx(facts))) {
    return { refusal: 'not-mlx', reason: notMlxReason(facts) }
  }

  if (!isEmpty(facts.headers)) {
    return null
  }

  if (facts.isGated) {
    return {
      refusal: 'gated',
      reason:
        'The author asks you to accept terms first, and this layout is not one the engine knows.',
    }
  }

  return { refusal: 'incomplete', reason: 'The weight files could not be read.' }
}

function noWeightsReason(facts: RepoFacts): string {
  if (hasFile(facts, /\.gguf$/)) {
    return 'This is a GGUF model. The engine only runs models already converted to MLX.'
  }

  if (hasFile(facts, /\.onnx$/)) {
    return 'This is an ONNX model. The engine only runs models already converted to MLX.'
  }

  if (hasFile(facts, /\.(?:bin|pt|pth|ckpt|npz)$/)) {
    return 'The weights are not safetensors files. Other formats can run code or need a conversion.'
  }

  return 'The repo has no model weights.'
}

function notMlxReason(facts: RepoFacts): string {
  if (hasFile(facts, /\.gguf$/)) {
    return 'This repo mixes loose files for several apps. The engine needs one complete MLX model.'
  }

  if (facts.libraryName === 'diffusers' || hasFile(facts, /^model_index\.json$/)) {
    return 'This is a PyTorch (diffusers) model. The engine only runs models already converted to MLX.'
  }

  return 'Nothing in the weights shows an MLX conversion. The engine only runs models already converted to MLX.'
}

/** An mflux save is known by its tensors. A config.json beside it is only a note by the uploader. */
export function findLayout(facts: RepoFacts): MlxLayout | null {
  const isMfluxSave = facts.headers.some(isMfluxHeader)
  const modelType = facts.config?.model_type

  const layout = MLX_LAYOUTS.find((entry) => {
    if (!isNil(entry.baseModel)) {
      return isNil(modelType) && hasBaseModel(facts, entry.baseModel) && hasTensors(facts, entry)
    }

    if (isNil(entry.modelType)) {
      return isMfluxSave && hasTensors(facts, entry)
    }

    return !isMfluxSave && entry.modelType === modelType
  })

  if (!isNil(layout) || !isMfluxSave) {
    return layout ?? null
  }

  return baseModelLayout(facts)
}

/**
 * Layout of a repo whose weights stay closed until the user accepts its terms.
 * File names and the base model have to match. The tensors are checked after sign-in.
 */
export function findClosedLayout(facts: RepoFacts): MlxLayout | null {
  if (!facts.isGated || !isEmpty(facts.headers) || !claimsMlx(facts)) {
    return null
  }

  return (
    MLX_LAYOUTS.find((layout) => {
      return (
        !isNil(layout.baseModel) &&
        hasBaseModel(facts, layout.baseModel) &&
        isEmpty(missingParts(facts, layout))
      )
    }) ?? closedBaseLayout(facts)
  )
}

function closedBaseLayout(facts: RepoFacts): MlxLayout | null {
  const layout = baseModelLayout(facts)

  // Only mflux and MLX-Gen write numbered transformer shards, so the names say who saved it.
  if (isNil(layout) || hasControl(facts) || !isEmpty(missingParts(facts, layout))) {
    return null
  }

  return layout
}

/** Control and fill models need a pose, depth or mask input. */
function hasControl(facts: RepoFacts): boolean {
  return (
    hasFile(facts, /controlnet/i) || /controlnet|catvton|-(?:fill|depth|redux)-/i.test(facts.repoId)
  )
}

function hasBaseModel(facts: RepoFacts, pattern: RegExp): boolean {
  return facts.tags.some((tag) => {
    return tag.startsWith('base_model:') && pattern.test(tag)
  })
}

function missingParts(facts: RepoFacts, layout: MlxLayout): string[] {
  return layout.parts
    .filter((rule) => {
      return !hasFile(facts, rule.path)
    })
    .map((rule) => {
      return rule.part
    })
}

export function refuseUnknown(facts: RepoFacts): Refusal {
  if (hasControl(facts)) {
    return { refusal: 'wrong-task', reason: CONTROL_REASON }
  }

  if (!isNil(facts.pipelineTag) && !isOneOf(MEDIA_TASKS, facts.pipelineTag)) {
    return {
      refusal: 'wrong-task',
      reason: `This model is for ${facts.pipelineTag.replaceAll('-', ' ')}. The engine makes images, video and audio.`,
    }
  }

  return { refusal: 'other-layout', reason: otherLayoutReason(facts) }
}

function otherLayoutReason(facts: RepoFacts): string {
  if (facts.headers.some(isMfluxHeader)) {
    return 'The engine does not know this model, or the repo does not name the original model.'
  }

  return `This is an MLX model made for ${runtimeOf(facts)}. The engine cannot load that layout.`
}

function runtimeOf(facts: RepoFacts): string {
  const library = facts.libraryName

  if (library === 'mlx-serve' || facts.tags.includes('mlx-serve')) {
    return 'mlx-serve'
  }

  if (isOneOf(MLX_LIBRARIES, library) && library !== 'mlx') {
    return library
  }

  return 'another app'
}

export function refuseLayout(facts: RepoFacts, layout: MlxLayout): Refusal | null {
  if (hasControl(facts)) {
    return { refusal: 'wrong-task', reason: CONTROL_REASON }
  }

  // Every LTX release shares one type. A 2.5 pack for this engine has no config.json.
  if (layout.id === LTX_LAYOUT_ID && !String(facts.config?.model_version ?? '').startsWith('2.3')) {
    return { refusal: 'other-layout', reason: otherLayoutReason(facts) }
  }

  const missing = missingParts(facts, layout)

  if (!isEmpty(missing)) {
    return {
      refusal: 'incomplete',
      reason: `Looks like ${layout.title}, but these files are missing or named differently: ${missing.join(', ')}.`,
    }
  }

  if (!hasTensors(facts, layout) || !hasKnownWidth(facts, layout)) {
    return { refusal: 'other-layout', reason: otherLayoutReason(facts) }
  }

  return null
}

function hasTensors(facts: RepoFacts, layout: MlxLayout): boolean {
  return layout.tensors.every((name) => {
    return hasTensor(facts, name)
  })
}

function hasKnownWidth(facts: RepoFacts, layout: MlxLayout): boolean {
  const rule = layout.width

  if (isNil(rule)) {
    return true
  }

  return facts.headers.some((header) => {
    const width = header.tensors[rule.tensor]?.shape[0]

    return !isNil(width) && rule.widths.includes(width)
  })
}
