import { MlxAddLoraBodySchema } from '@/core/api/mlx'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { addMlxLora } from '@/server/mlx/add-model'
import { mlxStatus } from '@/server/mlx/service'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

/** Downloads one LoRA for this model. */
export async function POST(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params
    const body = MlxAddLoraBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await secretsReadyForRead()
    await addMlxLora(id, body.data)

    return jsonResponse(await mlxStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
