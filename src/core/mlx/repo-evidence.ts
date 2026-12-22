import { isEmpty, isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import type { RepoFacts, RepoFile, WeightHeader } from './repo-facts'

const DEV_TRANSFORMER = 'transformer-dev.safetensors'
const DISTILLED_TRANSFORMER = 'transformer-distilled.safetensors'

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
    return /^transformer[/._-]/.test(file.path)
  })

  if (!isEmpty(transformer)) {
    return withoutSpareTransformer(transformer).map((file) => {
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
 * The engine holds one transformer at a time and prefers the distilled one,
 * so the dev copy beside it is neither checked nor downloaded.
 */
export function withoutSpareTransformer(files: readonly RepoFile[]): RepoFile[] {
  const hasDistilled = files.some((file) => {
    return file.path === DISTILLED_TRANSFORMER
  })

  return files.filter((file) => {
    return !hasDistilled || file.path !== DEV_TRANSFORMER
  })
}

/** True when the repo page says MLX. Not a proof. */
export function claimsMlx(facts: Pick<RepoFacts, 'libraryName' | 'tags'>): boolean {
  return isOneOf(MLX_LIBRARIES, facts.libraryName) || facts.tags.includes('mlx')
}

/** True when a header was written by MLX: quantized triplets or an MLX tool's metadata. */
export function isMlxHeader(header: WeightHeader): boolean {
  if (header.metadata.format === 'mlx' || !isNil(header.metadata.mflux_version)) {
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
