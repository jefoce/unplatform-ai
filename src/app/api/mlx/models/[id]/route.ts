import { MlxEditBodySchema } from '@/core/api/mlx'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { deleteMlxModel, editMlxModel } from '@/server/mlx/service'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export async function PATCH(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params
    const body = MlxEditBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse(await editMlxModel(id, body.data))
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params

    return jsonResponse(await deleteMlxModel(id))
  } catch (error) {
    return errorResponse(error)
  }
}
