import { MlxAddBundleBodySchema } from '@/core/api/mlx'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { addMlxBundle } from '@/server/mlx/add-bundle'
import { mlxStatus } from '@/server/mlx/service'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

/** Downloads the tested add-ons of this model and turns them on. */
export async function POST(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params
    const body = MlxAddBundleBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await secretsReadyForRead()
    await addMlxBundle(id, body.data.hasAcceptedLicense)

    return jsonResponse(await mlxStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
