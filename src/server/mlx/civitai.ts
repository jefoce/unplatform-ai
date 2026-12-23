import 'server-only'

import { isNil } from 'lodash-es'

import { type CivitaiModel, CivitaiModelSchema } from '@/core/mlx/civitai'
import type { Dict } from '@/core/utility-types'

import { HttpError } from '../errors'
import { getSecret } from '../secrets'
import { assertRemoteOk, readRemoteText, remoteFetch, type RemoteSite } from './remote-fetch'

const CIVITAI_HOST = 'civitai.com'
const CIVITAI_ORIGIN = `https://${CIVITAI_HOST}`
const TIMEOUT_MS = 20_000
const MAX_JSON_BYTES = 16 * 1024 * 1024

/** Their storage: own subdomains, and a bucket at Cloudflare. */
const BUCKET_HOST = /^civitai-[a-z0-9-]+\.[0-9a-f]{32}\.r2\.cloudflarestorage\.com$/

const CIVITAI_SITE: RemoteSite = {
  name: 'Civitai',
  authHeaders,
  isAllowedHost: (host) => {
    return host === CIVITAI_HOST || host.endsWith(`.${CIVITAI_HOST}`) || BUCKET_HOST.test(host)
  },
}

/** Model page with all its versions, or null when there is none. */
export async function fetchCivitaiModel(modelId: string): Promise<CivitaiModel | null> {
  const response = await remoteFetch({
    url: `${CIVITAI_ORIGIN}/api/v1/models/${modelId}`,
    headers: {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
    site: CIVITAI_SITE,
  })

  if ([400, 401, 403, 404].includes(response.status)) {
    await response.body?.cancel()

    return null
  }

  assertRemoteOk(response, CIVITAI_SITE)
  const text = await readRemoteText(response, { site: CIVITAI_SITE, maxBytes: MAX_JSON_BYTES })
  const parsed = CivitaiModelSchema.safeParse(JSON.parse(text))

  if (!parsed.success) {
    throw new HttpError(502, 'Civitai sent an answer the app does not understand')
  }

  return parsed.data
}

interface CivitaiFileRef {
  versionId: string

  /** Starts with the id of the file. */
  path: string
}

interface OpenCivitaiFileParams extends CivitaiFileRef {
  start: number
  signal: AbortSignal
}

/** Opens one file from `start` on. */
export function openCivitaiFile(params: OpenCivitaiFileParams): Promise<Response> {
  const { versionId, path, start, signal } = params
  const [fileId = ''] = path.split('/')
  const headers: Dict<string> = {}

  if (start > 0) {
    headers.range = `bytes=${start}-`
  }

  return remoteFetch({
    url: `${CIVITAI_ORIGIN}/api/download/models/${versionId}?fileId=${encodeURIComponent(fileId)}`,
    headers,
    signal,
    site: CIVITAI_SITE,
  })
}

/** Many authors only allow signed-in downloads. Says so before the download starts. */
export async function assertCivitaiAccess(ref: CivitaiFileRef): Promise<void> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const response = await openCivitaiFile({ ...ref, start: 0, signal })

  await response.body?.cancel()

  if (!response.ok) {
    throw new HttpError(400, civitaiDownloadError(response.status))
  }
}

export function civitaiDownloadError(status: number): string {
  if (status !== 401 && status !== 403) {
    return `Civitai answered with status ${status}`
  }

  if (isNil(getSecret('CIVITAI_TOKEN'))) {
    return 'The author allows this download only with a Civitai account. Add your Civitai API key in Settings.'
  }

  return 'Civitai refused the download. Check your API key in Settings, and that the file is free on its page.'
}

/** The key goes to Civitai itself only, never to the file host a download redirects to. */
function authHeaders(url: string): Dict<string> {
  const token = getSecret('CIVITAI_TOKEN')

  if (isNil(token) || new URL(url).hostname !== CIVITAI_HOST) {
    return {}
  }

  return { authorization: `Bearer ${token}` }
}
