import { isCustomEndpointMockMode } from '@/server/config/mock-mode'
import { errorResponse, jsonError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { resetMockReachability } from '@/server/services/custom-mock-control'

export const dynamic = 'force-dynamic'

/**
 * Restores every demo endpoint to its default reachability.
 * Dev and e2e only.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (!isCustomEndpointMockMode()) {
      return jsonError({ status: 404, error: 'Not found' })
    }

    await resetMockReachability()

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
