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

const HUB_ORIGIN = 'https://huggingface.co'
const TIMEOUT_MS = 20_000
const MAX_REDIRECTS = 3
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

  // Hugging Face answers 401 for a missing repo too, so the two look the same.
  if ([401, 403, 404].includes(response.status)) {
    await response.body?.cancel()

    return null
  }

  assertOk(response)
  const parsed = HubModelSchema.safeParse(JSON.parse(await readText(response, MAX_JSON_BYTES)))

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
    const json: unknown = JSON.parse(await readText(response, MAX_JSON_BYTES))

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
  const response = await hubFetch(fileUrl(ref), headers)

  // A 200 would be the whole weight file. Never read it.
  if (response.status !== 206) {
    await response.body?.cancel()

    return null
  }

  return Buffer.from(await response.arrayBuffer())
}

function fileUrl(ref: HubFileRef): string {
  const path = ref.path.split('/').map(encodeURIComponent).join('/')

  return `${HUB_ORIGIN}/${ref.repoId}/resolve/${encodeURIComponent(ref.revision)}/${path}`
}

/** Follows redirects by hand, so a repo can never send the app to another host. */
async function hubFetch(url: string, headers: Dict<string> = {}): Promise<Response> {
  let current = url

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    assertHubUrl(current)

    const response = await fetch(current, {
      headers,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new HttpError(502, 'Could not reach Hugging Face')
    })

    const location = response.headers.get('location')

    if (response.status < 300 || response.status >= 400 || isNil(location)) {
      return response
    }

    await response.body?.cancel()
    current = new URL(location, current).href
  }

  throw new HttpError(502, 'Hugging Face redirected too many times')
}

function assertHubUrl(value: string): void {
  const url = new URL(value)
  const isHubHost = url.hostname === 'huggingface.co' || url.hostname.endsWith('.hf.co')

  if (url.protocol !== 'https:' || !isHubHost) {
    throw new HttpError(502, 'Hugging Face redirected to a host the app does not allow')
  }
}

function assertOk(response: Response): void {
  if (response.status === 429) {
    throw new HttpError(429, 'Hugging Face is limiting requests. Try again in a few minutes.')
  }

  if (!response.ok) {
    throw new HttpError(502, `Hugging Face answered with status ${response.status}`)
  }
}

async function readText(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length') ?? 0)

  if (declared > maxBytes) {
    await response.body?.cancel()

    throw new HttpError(502, 'Hugging Face sent an answer that is too large')
  }

  const text = await response.text()

  if (text.length > maxBytes) {
    throw new HttpError(502, 'Hugging Face sent an answer that is too large')
  }

  return text
}
