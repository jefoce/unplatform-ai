import { isNil } from 'lodash-es'

import { MAX_UPLOAD_BYTES } from '@/core/constants'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonError, jsonResponse } from '@/server/http'
import { writeMaskBytes } from '@/server/masks/files'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47])

function rejectOversized(header: string | null): void {
  if (isNil(header)) {
    return
  }

  const size = Number(header)

  if (Number.isFinite(size) && size > MAX_UPLOAD_BYTES) {
    throw new HttpError(413, 'Request body too large')
  }
}

async function readBodyBytes(request: Request): Promise<Buffer> {
  rejectOversized(request.headers.get('content-length'))

  const body = request.body

  if (isNil(body)) {
    throw new HttpError(400, 'Mask PNG required')
  }

  const chunks: Buffer[] = []
  let total = 0
  const reader = body.getReader()

  for (;;) {
    const { done: isDone, value } = await reader.read()

    if (isDone) {
      break
    }

    total += value.byteLength

    if (total > MAX_UPLOAD_BYTES) {
      await reader.cancel()

      throw new HttpError(413, 'Request body too large')
    }

    chunks.push(Buffer.from(value))
  }

  return Buffer.concat(chunks)
}

/**
 * Stores a mask PNG sent as a raw body, so a large mask never enters the
 * 1 MiB JSON cap.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (request.headers.get('content-type')?.startsWith('image/png') !== true) {
      return jsonError({ status: 415, error: 'PNG required' })
    }

    const bytes = await readBodyBytes(request)

    if (!bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      return jsonError({ status: 400, error: 'PNG required' })
    }

    const id = await writeMaskBytes(bytes)

    return jsonResponse({ id })
  } catch (error) {
    return errorResponse(error)
  }
}
