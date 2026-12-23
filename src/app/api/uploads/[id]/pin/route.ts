import { isNil } from 'lodash-es'

import { errorResponse, jsonError, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { pinLinkedUpload } from '@/server/services/upload-pin'

interface PinParams {
  id: string
}

interface PinRouteContext {
  params: Promise<PinParams>
}

/**
 * Copies a record-linked upload so its draft reference survives deleting the source.
 */
export async function POST(request: Request, { params }: PinRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params
    const item = await pinLinkedUpload(id)

    if (isNil(item)) {
      return jsonError({ status: 404, error: 'Upload not found' })
    }

    return jsonResponse(item)
  } catch (error) {
    return errorResponse(error)
  }
}
