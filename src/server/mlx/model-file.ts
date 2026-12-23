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

  if (status === 401 || status === 403) {
    return 'Hugging Face refused the download. Accept the terms on the repo page, and connect Hugging Face in Settings.'
  }

  return `Hugging Face answered with status ${status}`
}
