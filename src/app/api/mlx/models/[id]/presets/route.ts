import { MlxPresetsBodySchema } from '@/core/api/mlx'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { saveMlxPresets } from '@/server/mlx/service'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export async function PATCH(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params
    const body = MlxPresetsBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse(await saveMlxPresets(id, body.data))
  } catch (error) {
    return errorResponse(error)
  }
}
