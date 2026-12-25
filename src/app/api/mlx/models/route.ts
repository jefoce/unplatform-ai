import { MlxAddBodySchema } from '@/core/api/mlx'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { addMlxModelWithFix } from '@/server/mlx/add-bundle'
import { mlxStatus } from '@/server/mlx/service'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MlxAddBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await secretsReadyForRead()

    await addMlxModelWithFix(body.data)

    return jsonResponse(await mlxStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
