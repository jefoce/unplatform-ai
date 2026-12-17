import { isCustomEndpointMockMode } from '@/server/config/mock-mode'
import { errorResponse, jsonError, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import {
  readBlurPreviewRenders,
  resetBlurPreviewRenders,
} from '@/server/services/blur-preview-renders'

export const dynamic = 'force-dynamic'

/**
 * Reads the blur preview render count for the drag e2e. Dev and e2e only.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (!isCustomEndpointMockMode()) {
      return jsonError({ status: 404, error: 'Not found' })
    }

    return jsonResponse({ renders: readBlurPreviewRenders() })
  } catch (error) {
    return errorResponse(error)
  }
}

/**
 * Clears the count before a measured drag. Dev and e2e only.
 */
export async function DELETE(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (!isCustomEndpointMockMode()) {
      return jsonError({ status: 404, error: 'Not found' })
    }

    resetBlurPreviewRenders()

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
