import 'server-only'

import { isCivitaiRepo } from '@/core/mlx/civitai'
import { ACCESS_ERRORS } from '@/core/mlx/repo-terms'

import { civitaiDownloadError, openCivitaiFile } from './civitai'
import { openHubFile } from './hub'

interface OpenModelFileParams {
  repoId: string
  revision: string
  path: string
  start: number
  signal: AbortSignal
}

/** Opens one file at its site, from `start` on. */
export function openModelFile(params: OpenModelFileParams): Promise<Response> {
  if (isCivitaiRepo(params.repoId)) {
    return openCivitaiFile({ ...params, versionId: params.revision })
  }

  return openHubFile(params)
}

export function downloadError(repoId: string, status: number): string {
  if (isCivitaiRepo(repoId)) {
    return civitaiDownloadError(status)
  }

  if (status === 401) {
    return ACCESS_ERRORS.account
  }

  // Signed in, and the owner of the repo has not let this account in.
  if (status === 403) {
    return ACCESS_ERRORS.terms
  }

  return `Hugging Face answered with status ${status}`
}
