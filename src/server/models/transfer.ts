import 'server-only'

import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'

import { isNil } from 'lodash-es'

import type { ModelFile } from '@/core/models/model-schema'

import { ModelError } from './errors'
import { fetchModelUrl } from './fetch-model'

export interface OpenDownloadParams {
  url: string
  existing: number
  signal: AbortSignal
  fetcher: typeof fetch
}

export async function openDownload(params: OpenDownloadParams): Promise<Response> {
  const { url, existing, signal, fetcher } = params
  const headers = new Headers()

  if (existing > 0) {
    headers.set('range', `bytes=${existing}-`)
  }

  return fetchModelUrl({ url, headers, fetcher, signal })
}

export interface WriteBodyParams {
  response: Response
  part: string
  start: number
  file: ModelFile
}

export async function writeBody(params: WriteBodyParams): Promise<void> {
  const { response, part, start, file } = params
  const body = response.body

  if (isNil(body)) {
    throw new ModelError('network', `Empty response for ${file.path}`)
  }

  const declared = response.headers.get('content-length')

  if (!isNil(declared) && Number(declared) !== file.bytes - start) {
    await body.cancel()

    throw new ModelError('network', `Unexpected size for ${file.path}`)
  }

  const flags = start > 0 ? 'a' : 'w'

  try {
    await pipeline(
      Readable.fromWeb(body as unknown as ReadableStream),
      createWriteStream(part, { flags }),
    )
  } catch {
    throw new ModelError('network', `Download broke for ${file.path}`)
  }
}
