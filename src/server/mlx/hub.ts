import 'server-only'

import { isNil } from 'lodash-es'

import { isRecord } from '@/core/guards'
import {
  type HubModel,
  HubModelSchema,
  parseWeightHeader,
  type WeightHeader,
} from '@/core/mlx/repo-facts'
import type { RepoLink } from '@/core/mlx/repo-link'
import type { Dict } from '@/core/utility-types'

import { HttpError } from '../errors'
import { hasSiteAccess, siteToken } from '../model-sites/access'
import {
  assertRemoteOk,
  readRemoteBytes,
  readRemoteText,
  remoteFetch,
  type RemoteSite,
} from './remote-fetch'

const HUB_HOST = 'huggingface.co'

export const HUB_ORIGIN = `https://${HUB_HOST}`
const TIMEOUT_MS = 20_000
const MAX_JSON_BYTES = 4 * 1024 * 1024
const MAX_HEADER_BYTES = 16 * 1024 * 1024
const FIRST_READ_BYTES = 256 * 1024
const LENGTH_BYTES = 8

interface HubFileRef {
  repoId: string
  revision: string
  path: string
}

interface ByteRange {
  start: number
  end: number
}

/** Repo facts pinned to one commit, or null when the repo is private or missing. */
export async function fetchHubModel(link: RepoLink): Promise<HubModel | null> {
  const revision = encodeURIComponent(link.revision)
  const url = `${HUB_ORIGIN}/api/models/${link.repoId}/revision/${revision}?blobs=true`
  const response = await hubFetch(url)

  if (response.status === 401 && hasSiteAccess('huggingface')) {
    await response.body?.cancel()

    throw new HttpError(
      400,
      'Hugging Face does not accept your account or token. Connect again in Settings.',
    )
  }

  // Without a token, Hugging Face answers 401 for a missing repo too.
  if ([401, 403, 404].includes(response.status)) {
    await response.body?.cancel()

    return null
  }

  assertRemoteOk(response, HUB_SITE)

  const parsed = HubModelSchema.safeParse(
    JSON.parse(await readRemoteText(response, { site: HUB_SITE, maxBytes: MAX_JSON_BYTES })),
  )

  if (!parsed.success) {
    throw new HttpError(502, 'Hugging Face sent an answer the app does not understand')
  }

  return parsed.data
}

export async function fetchHubJson(ref: HubFileRef): Promise<Dict<unknown> | null> {
  const response = await hubFetch(fileUrl(ref))

  if (!response.ok) {
    await response.body?.cancel()

    return null
  }

  try {
    const json: unknown = JSON.parse(
      await readRemoteText(response, { site: HUB_SITE, maxBytes: MAX_JSON_BYTES }),
    )

    if (!isRecord(json)) {
      return null
    }

    return json
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null
    }

    throw error
  }
}

/**
 * Reads a safetensors header with range requests. Weights are never downloaded.
 */
export async function fetchWeightHeader(ref: HubFileRef): Promise<WeightHeader | null> {
  const first = await fetchRange(ref, { start: 0, end: FIRST_READ_BYTES - 1 })

  if (isNil(first) || first.length <= LENGTH_BYTES) {
    return null
  }

  const length = Number(first.readBigUInt64LE(0))

  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_HEADER_BYTES) {
    return null
  }

  const end = LENGTH_BYTES + length
  let bytes = first

  if (bytes.length < end) {
    const rest = await fetchRange(ref, { start: bytes.length, end: end - 1 })

    if (isNil(rest)) {
      return null
    }

    bytes = Buffer.concat([bytes, rest])
  }

  if (bytes.length < end) {
    return null
  }

  try {
    return parseWeightHeader(ref.path, JSON.parse(bytes.toString('utf8', LENGTH_BYTES, end)))
  } catch {
    return null
  }
}

async function fetchRange(ref: HubFileRef, range: ByteRange): Promise<Buffer | null> {
  const headers = { range: `bytes=${range.start}-${range.end}` }
  const response = await hubFetch(fileUrl(ref), { headers })

  // A 200 would be the whole weight file. Never read it.
  if (response.status !== 206) {
    await response.body?.cancel()

    return null
  }

  return readRemoteBytes(response, { site: HUB_SITE, maxBytes: range.end - range.start + 1 })
}

interface OpenHubFileParams extends HubFileRef {
  start: number
  signal: AbortSignal
}

/** Opens one file at a pinned commit, from `start` on. The body may take hours. */
export async function openHubFile(params: OpenHubFileParams): Promise<Response> {
  const { start, signal } = params
  const headers: Dict<string> = {}

  if (start > 0) {
    headers.range = `bytes=${start}-`
  }

  return hubFetch(fileUrl(params), { headers, signal })
}

function fileUrl(ref: HubFileRef): string {
  const path = ref.path.split('/').map(encodeURIComponent).join('/')

  return `${HUB_ORIGIN}/${ref.repoId}/resolve/${encodeURIComponent(ref.revision)}/${path}`
}

interface HubFetchOptions {
  headers?: Dict<string>
  signal?: AbortSignal
}

function hubFetch(url: string, options: HubFetchOptions = {}): Promise<Response> {
  const { headers = {}, signal = AbortSignal.timeout(TIMEOUT_MS) } = options

  return remoteFetch({ url, headers, signal, site: HUB_SITE })
}

/** The token goes to Hugging Face itself only, never to the file host a download redirects to. */
async function authHeaders(url: string): Promise<Dict<string>> {
  if (new URL(url).hostname !== HUB_HOST) {
    return {}
  }

  const token = await siteToken('huggingface')

  if (isNil(token)) {
    return {}
  }

  return { authorization: `Bearer ${token}` }
}

export const HUB_SITE: RemoteSite = {
  name: 'Hugging Face',
  authHeaders,
  isAllowedHost: (host) => {
    return host === HUB_HOST || host.endsWith('.hf.co')
  },
}
