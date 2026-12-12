import { isNil } from 'lodash-es'

import { errorResponse, type IdRouteContext, jsonError } from '@/server/http'
import { readMaskPng } from '@/server/masks/files'
import { assertLocalRequest } from '@/server/request-guard'

export async function GET(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params
    const bytes = await readMaskPng(id)

    if (isNil(bytes)) {
      return jsonError({ status: 404, error: 'Mask not found' })
    }

    return new Response(new Uint8Array(bytes), {
      headers: {
        'Cache-Control': 'private, max-age=31536000, immutable',
        'Content-Type': 'image/png',
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
