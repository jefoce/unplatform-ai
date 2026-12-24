import { isEmpty, sumBy } from 'lodash-es'

import { baseNamesOf } from './base-models'
import type { MlxRepoFallback } from './check-types'
import { isRunnableBase, runnableBase } from './model-options'
import type { RepoFacts } from './repo-facts'
import { isDownloadable, isWeightFile } from './repo-files'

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
    const isSpare = hasParts && /^[^/]+\.safetensors$/.test(file.path)

    return isDownloadable(file.path) && !isSpare
  })

  const weights = files.filter((file) => {
    return isWeightFile(file.path)
  })

  if (isEmpty(weights)) {
    return null
  }

  return { base: guessBase(facts), files, downloadBytes: sumBy(files, 'bytes') }
}

function guessBase(facts: RepoFacts): string | null {
  if (isRunnableBase(facts.repoId)) {
    return facts.repoId
  }

  return runnableBase(baseNamesOf(facts))
}
