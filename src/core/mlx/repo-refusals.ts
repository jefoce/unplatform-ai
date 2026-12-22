import { isEmpty, isNil, isString } from 'lodash-es'

import { isOneOf } from '../guards'
import type { MlxRefusal } from './check-types'
import { LTX_LAYOUT_ID, MLX_LAYOUTS, type MlxLayout } from './mlx-layouts'
import { claimsMlx, hasFile, hasTensor, isMlxHeader, MLX_LIBRARIES } from './repo-evidence'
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
      reason: 'The author has to approve access first. The app has no Hugging Face sign-in yet.',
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

export function findLayout(facts: RepoFacts): MlxLayout | null {
  const modelType = facts.config?.model_type

  if (isString(modelType) && !isEmpty(modelType)) {
    return (
      MLX_LAYOUTS.find((layout) => {
        return layout.modelTypes.some((type) => {
          return isTypeOf(modelType, type)
        })
      }) ?? null
    )
  }

  const pipelineClass = facts.modelIndex?._class_name

  return (
    MLX_LAYOUTS.find((layout) => {
      if (!isNil(layout.pipelineClass) && layout.pipelineClass === pipelineClass) {
        return true
      }

      return !isNil(layout.markerTensor) && hasTensor(facts, layout.markerTensor)
    }) ?? null
  )
}

/** `flux2-klein-4b` is a `flux2`, and `minimax_h3_image` is not a `minimax_h3`. */
function isTypeOf(modelType: string, type: string): boolean {
  const hasExactLayout = MLX_LAYOUTS.some((layout) => {
    return layout.modelTypes.includes(modelType)
  })

  if (hasExactLayout) {
    return modelType === type
  }

  return modelType.startsWith(type)
}

export function refuseUnknown(facts: RepoFacts): Refusal {
  if (!isNil(facts.pipelineTag) && !isOneOf(MEDIA_TASKS, facts.pipelineTag)) {
    return {
      refusal: 'wrong-task',
      reason: `This model is for ${facts.pipelineTag.replaceAll('-', ' ')}. The engine makes images, video and audio.`,
    }
  }

  return { refusal: 'other-layout', reason: otherLayoutReason(facts) }
}

function otherLayoutReason(facts: RepoFacts): string {
  return `This is an MLX model made for ${runtimeOf(facts)}. The engine cannot load that layout.`
}

function runtimeOf(facts: RepoFacts): string {
  const isMflux = facts.headers.some((header) => {
    return !isNil(header.metadata.mflux_version)
  })

  if (isMflux) {
    return 'mflux'
  }

  const library = facts.libraryName

  if (isOneOf(MLX_LIBRARIES, library) && library !== 'mlx' && library !== 'mlx-serve') {
    return library
  }

  return 'another app'
}

export function refuseLayout(facts: RepoFacts, layout: MlxLayout): Refusal | null {
  // The 2.3 release shares the type and needs a text encoder from a second repo.
  if (layout.id === LTX_LAYOUT_ID && !String(facts.config?.model_version ?? '').startsWith('2.5')) {
    return {
      refusal: 'incomplete',
      reason: 'This LTX version needs a text encoder from another repo.',
    }
  }

  const missing = layout.parts.filter((rule) => {
    return !hasFile(facts, rule.path)
  })

  if (!isEmpty(missing)) {
    const names = missing.map((rule) => {
      return rule.part
    })

    return {
      refusal: 'incomplete',
      reason: `Looks like ${layout.title}, but these files are missing or named differently: ${names.join(', ')}.`,
    }
  }

  const hasAllTensors = layout.tensorGroups.every((group) => {
    return group.some((name) => {
      return hasTensor(facts, name)
    })
  })

  if (!hasAllTensors || !hasKnownWidth(facts, layout)) {
    return { refusal: 'other-layout', reason: otherLayoutReason(facts) }
  }

  return null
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
