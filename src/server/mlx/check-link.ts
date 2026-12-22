import 'server-only'

import os from 'node:os'

import { isEmpty, isNil } from 'lodash-es'

import { checkRepo } from '@/core/mlx/check-repo'
import type { MlxRepoCheck } from '@/core/mlx/check-types'
import { claimsMlx, headerPathsOf, isMlxHeader } from '@/core/mlx/repo-evidence'
import type { HubModel, RepoFacts, RepoFile, WeightHeader } from '@/core/mlx/repo-facts'
import type { RepoLink } from '@/core/mlx/repo-link'
import type { Dict } from '@/core/utility-types'

import { fetchHubJson, fetchHubModel, fetchWeightHeader } from './hub'

/** Shards of one transformer. More than this is not a model for one Mac. */
const MAX_HEADERS = 12

/**
 * Reads the facts of one repo at a pinned commit and checks them.
 * Only JSON files and weight headers are fetched.
 */
export async function checkMlxLink(link: RepoLink): Promise<MlxRepoCheck> {
  const model = await fetchHubModel(link)

  if (isNil(model)) {
    return {
      repoId: link.repoId,
      revision: null,
      result: 'unsupported',
      refusal: 'not-found',
      reason: 'The repo does not exist, or it is private.',
      limits: [],
      license: null,
      match: null,
    }
  }

  const facts = await readFacts(model)

  return checkRepo({ facts, memoryBytes: os.totalmem() })
}

async function readFacts(model: HubModel): Promise<RepoFacts> {
  const files = model.siblings.map((file): RepoFile => {
    return { path: file.rfilename, bytes: file.size ?? 0, sha256: file.lfs?.sha256 ?? null }
  })

  const [config, modelIndex, headers] = await Promise.all([
    readRepoJson({ model, files, path: 'config.json' }),
    readRepoJson({ model, files, path: 'model_index.json' }),
    readHeaders(model, files),
  ])

  const [license] = [model.cardData?.license ?? null].flat()

  return {
    repoId: model.id,
    revision: model.sha,
    libraryName: model.library_name ?? null,
    pipelineTag: model.pipeline_tag ?? null,
    tags: model.tags,
    isGated: model.gated !== false,
    license: {
      id: license ?? null,
      name: model.cardData?.license_name ?? null,
      url: `https://huggingface.co/${model.id}`,
    },
    files,
    config,
    modelIndex,
    headers,
  }
}

interface ReadRepoJsonParams {
  model: HubModel
  files: readonly RepoFile[]
  path: string
}

async function readRepoJson(params: ReadRepoJsonParams): Promise<Dict<unknown> | null> {
  const { model, files, path } = params

  const hasPath = files.some((file) => {
    return file.path === path
  })

  if (!hasPath) {
    return null
  }

  return fetchHubJson({ repoId: model.id, revision: model.sha, path })
}

/** One header decides if the rest are worth reading. */
async function readHeaders(model: HubModel, files: readonly RepoFile[]): Promise<WeightHeader[]> {
  const [firstPath, ...paths] = headerPathsOf(files).slice(0, MAX_HEADERS)

  if (isNil(firstPath)) {
    return []
  }

  const readHeader = async (path: string): Promise<WeightHeader | null> => {
    return fetchWeightHeader({ repoId: model.id, revision: model.sha, path })
  }

  const first = await readHeader(firstPath)

  if (isNil(first)) {
    return []
  }

  const isClaimed = claimsMlx({ libraryName: model.library_name ?? null, tags: model.tags })

  if (isEmpty(paths) || (!isClaimed && !isMlxHeader(first))) {
    return [first]
  }

  const rest = await Promise.all(paths.map(readHeader))

  return [first, ...rest].filter((header) => {
    return !isNil(header)
  })
}
