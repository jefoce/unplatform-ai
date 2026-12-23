import { errorResponse, type IdRouteContext, jsonResponse } from '@/server/http'
import { cancelTool } from '@/server/jobs/tool-queue'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params
    const outcome = await cancelTool(id)

    return jsonResponse({ outcome })
  } catch (error) {
    return errorResponse(error)
  }
}
