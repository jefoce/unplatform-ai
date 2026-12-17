import { MAX_UPLOAD_BYTES } from '@/core/constants'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonError, jsonResponse } from '@/server/http'
import { writeMaskBytes } from '@/server/masks/files'
import { assertLocalRequest, readCappedBytes } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47])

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

    const bytes = await readCappedBytes({
      request,
      capBytes: MAX_UPLOAD_BYTES,
      missingError: new HttpError(400, 'Mask PNG required'),
    })

    if (!bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      return jsonError({ status: 400, error: 'PNG required' })
    }

    const id = await writeMaskBytes(bytes)

    return jsonResponse({ id })
  } catch (error) {
    return errorResponse(error)
  }
}
