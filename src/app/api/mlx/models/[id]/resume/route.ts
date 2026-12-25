import { errorResponse, type IdRouteContext, jsonResponse } from '@/server/http'
import { resumeMlxModel } from '@/server/mlx/service'
import { assertLocalRequest } from '@/server/request-guard'

export async function POST(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params

    return jsonResponse(await resumeMlxModel(id))
  } catch (error) {
    return errorResponse(error)
  }
}
