import { isEmpty, isNil } from 'lodash-es'

import { isOneOf } from '../guards'

const REPO_PART_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/
const REVISION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const HUB_HOSTS = new Set(['huggingface.co', 'www.huggingface.co', 'hf.co'])
const REVISION_VIEWS = ['tree', 'blob', 'resolve'] as const
const OTHER_REPO_KINDS = new Set(['datasets', 'spaces', 'collections', 'papers', 'docs', 'blog'])

export interface RepoLink {
  repoId: string
  revision: string
}

/**
 * Reads a pasted Hugging Face model link or an `owner/name` id.
 * Anything else is null, so no other host is ever contacted.
 */
export function parseRepoLink(text: string): RepoLink | null {
  const parts = repoPathParts(text.trim())

  if (isNil(parts)) {
    return null
  }

  const [owner = '', name = '', view, revision] = parts

  if (!isRepoOwner(owner) || !isRepoPart(name)) {
    return null
  }

  const repoId = `${owner}/${name}`

  if (!isOneOf(REVISION_VIEWS, view) || isNil(revision)) {
    return { repoId, revision: 'main' }
  }

  if (!REVISION_PATTERN.test(revision)) {
    return null
  }

  return { repoId, revision }
}

function repoPathParts(text: string): string[] | null {
  const hasScheme = text.includes('://')
  const [host = '', ...rest] = text.split('/')

  if (!hasScheme && !HUB_HOSTS.has(host)) {
    // Not a link, so only a plain `owner/name` is left.
    if (rest.length !== 1) {
      return null
    }

    return [host, ...rest]
  }

  const address = hasScheme ? text : `https://${text}`

  try {
    const url = new URL(address)

    if (url.protocol !== 'https:' || !HUB_HOSTS.has(url.hostname)) {
      return null
    }

    return url.pathname.split('/').filter((part) => {
      return !isEmpty(part)
    })
  } catch {
    return null
  }
}

function isRepoOwner(part: string): boolean {
  return !OTHER_REPO_KINDS.has(part) && isRepoPart(part)
}

function isRepoPart(part: string): boolean {
  return REPO_PART_PATTERN.test(part) && !part.includes('..')
}
