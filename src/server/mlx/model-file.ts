import 'server-only'

import { isCivitaiRepo } from '@/core/mlx/civitai'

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
    return 'This download needs a Hugging Face account. Connect it in Settings.'
  }

  // Signed in, and the owner of the repo has not let this account in.
  if (status === 403) {
    return 'Hugging Face knows your account, but you have no access yet. Accept the terms on the repo page, then try again.'
  }

  return `Hugging Face answered with status ${status}`
}
