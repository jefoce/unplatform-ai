import { isEmpty, isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import type { RepoFacts, RepoFile, WeightHeader } from './repo-facts'

const TRANSFORMER_PATTERN = /^transformer[/._-]|^\d+\.safetensors$/
const DISTILLED_PATTERN = /^transformer-distilled(?:-[\d.]+)?\.safetensors$/
const SPARE_PATTERN = /^transformer-|distilled-lora|^spatial_upscaler_x1_5|^temporal_upscaler/

export const MLX_LIBRARIES = [
  'mlx',
  'mlx-serve',
  'mflux',
  'mlx-gen',
  'mlx-video',
  'mlx-audio',
  'diffusionkit',
] as const

/**
 * Weight files whose headers the check needs, the transformer first.
 */
export function headerPathsOf(files: readonly RepoFile[]): string[] {
  const weights = files.filter((file) => {
    return file.path.endsWith('.safetensors')
  })

  const transformer = weights.filter((file) => {
    return TRANSFORMER_PATTERN.test(file.path)
  })

  if (!isEmpty(transformer)) {
    return withoutSpareFiles(transformer).map((file) => {
      return file.path
    })
  }

  const largest = weights.toSorted((a, b) => {
    return b.bytes - a.bytes
  })[0]

  if (isNil(largest)) {
    return []
  }

  return [largest.path]
}

/**
 * The LTX runtime takes the distilled transformer with the latest version in its name.
 * Other variants, LoRAs and unused upscalers are neither checked nor downloaded.
 */
export function withoutSpareFiles(files: readonly RepoFile[]): RepoFile[] {
  const used = files
    .map((file) => {
      return file.path
    })
    .filter((path) => {
      return DISTILLED_PATTERN.test(path)
    })
    // `-1.1.safetensors` sorts before `.safetensors`, so compare without the extension.
    .toSorted((a, b) => {
      return a.replace('.safetensors', '').localeCompare(b.replace('.safetensors', ''))
    })
    .at(-1)

  if (isNil(used)) {
    return [...files]
  }

  return files.filter((file) => {
    return file.path === used || !SPARE_PATTERN.test(file.path)
  })
}

/** True when the repo page says MLX. Not a proof. */
export function claimsMlx(facts: Pick<RepoFacts, 'libraryName' | 'tags'>): boolean {
  return isOneOf(MLX_LIBRARIES, facts.libraryName) || facts.tags.includes('mlx')
}

/** True when a header was written by MLX: quantized triplets or an MLX tool's metadata. */
export function isMlxHeader(header: WeightHeader): boolean {
  if (header.metadata.format === 'mlx' || isMfluxHeader(header)) {
    return true
  }

  return Object.entries(header.tensors).some(([name, tensor]) => {
    if (tensor.dtype !== 'U32' || !name.endsWith('.weight')) {
      return false
    }

    const base = name.slice(0, -'.weight'.length)

    return !isNil(header.tensors[`${base}.scales`])
  })
}

/** True when mflux saved the file. mflux only loads its quantized saves with this mark. */
export function isMfluxHeader(header: WeightHeader): boolean {
  return !isNil(header.metadata.mflux_version) || !isNil(header.metadata.quantization_level)
}

export function hasFile(facts: RepoFacts, pattern: RegExp): boolean {
  return facts.files.some((file) => {
    return pattern.test(file.path)
  })
}

export function hasTensor(facts: RepoFacts, name: string): boolean {
  return facts.headers.some((header) => {
    return !isNil(header.tensors[name])
  })
}
