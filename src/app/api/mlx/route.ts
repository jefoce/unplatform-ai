import { MlxLimitBodySchema } from '@/core/api/mlx'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { mlxStatus, setMlxMemoryLimit } from '@/server/mlx/service'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await mlxStatus())
  } catch (error) {
    return errorResponse(error)
  }
}

export async function PATCH(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MlxLimitBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse(await setMlxMemoryLimit(body.data.memoryLimitGb))
  } catch (error) {
    return errorResponse(error)
  }
}
