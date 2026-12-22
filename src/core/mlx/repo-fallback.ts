import { isEmpty, sumBy } from 'lodash-es'

import { baseNamesOf } from './base-models'
import type { MlxRepoFallback } from './check-types'
import { isRunnableBase, runnableBase } from './model-options'
import type { RepoFacts } from './repo-facts'

/** Pickle files stay out: opening one can run code. */
const FILE_PATTERN =
  /\.(?:safetensors|gguf|json|jinja|model)$|(?:^|\/)(?:merges|vocab)\.txt$|^(?:LICENSE|NOTICE)/

const WEIGHT_PATTERN = /\.(?:safetensors|gguf)$/

/**
 * What a download fetches when the check could not prove the layout.
 * mflux also reads full models in the diffusers layout, so many of these do run.
 */
export function fallbackOf(facts: RepoFacts): MlxRepoFallback | null {
  const hasParts = facts.files.some((file) => {
    return /^(?:transformer|unet)\/.+\.safetensors$/.test(file.path)
  })

  const files = facts.files.filter((file) => {
    // A single file next to the parts holds the same weights again.
    const isSpare = hasParts && /^[^/]+\.(?:safetensors|gguf)$/.test(file.path)

    return FILE_PATTERN.test(file.path) && !isSpare
  })

  const weights = files.filter((file) => {
    return WEIGHT_PATTERN.test(file.path)
  })

  if (isEmpty(weights)) {
    return null
  }

  const canRead = weights.some((file) => {
    return file.path.endsWith('.safetensors')
  })

  let base: string | null = null

  if (canRead) {
    base = guessBase(facts)
  }

  return { base, files, downloadBytes: sumBy(files, 'bytes') }
}

function guessBase(facts: RepoFacts): string | null {
  if (isRunnableBase(facts.repoId)) {
    return facts.repoId
  }

  return runnableBase(baseNamesOf(facts))
}
