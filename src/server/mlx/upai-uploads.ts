import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'

import { isNil } from 'lodash-es'

import { sizeOrNull } from '../models/store'
import { mlxUploadFile } from './job-files'
import { invalid, readBody, RouteError, sendJson } from './upai-http'

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024
const DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/
const UPLOAD_REF = /^upai-upload:([0-9a-f]{64})$/

/** Data URLs and uploads only. The engine never opens a link. */
export async function referenceFile(url: string): Promise<string> {
  if (UPLOAD_REF.test(url)) {
    return uploadedFile(url)
  }

  const base64 = DATA_URL.exec(url)?.[1]

  if (isNil(base64)) {
    throw invalid('Reference images must be PNG, JPEG or WebP')
  }

  return storeUpload(Buffer.from(base64, 'base64'))
}

/** A file the app sent to this server before the run. */
export async function uploadedFile(url: string): Promise<string> {
  const sha256 = UPLOAD_REF.exec(url)?.[1]

  if (isNil(sha256)) {
    throw invalid('Upload the file first')
  }

  const file = mlxUploadFile(sha256)

  if (isNil(await sizeOrNull(file))) {
    throw new RouteError({
      status: 404,
      code: 'upload_not_found',
      message: 'The uploaded file is gone',
    })
  }

  return file
}

async function storeUpload(bytes: Buffer): Promise<string> {
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const file = mlxUploadFile(sha256)

  await fs.writeFile(file, bytes, { mode: 0o600 })

  return file
}

export async function saveUpload(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const body = await readBody(request, MAX_UPLOAD_BYTES)
  const headers = { 'content-type': request.headers['content-type'] ?? '' }

  const form = await new Response(new Uint8Array(body), { headers }).formData().catch(() => {
    throw invalid('Invalid upload')
  })

  const file = form.get('file')

  if (!(file instanceof File) || file.size === 0) {
    throw invalid('Empty upload')
  }

  const bytes = Buffer.from(await file.arrayBuffer())
  const sha256 = createHash('sha256').update(bytes).digest('hex')

  await storeUpload(bytes)

  const stored = {
    sha256,
    ref: `upai-upload:${sha256}`,
    size: bytes.length,
    content_type: file.type,
    filename: file.name,
  }

  sendJson({ response, status: 201, data: stored })
}

export async function sendUploadState(id: string, response: ServerResponse): Promise<void> {
  const isMissing = isNil(await sizeOrNull(mlxUploadFile(id)))
  const status = isMissing ? 404 : 200

  response.writeHead(status).end()
}
