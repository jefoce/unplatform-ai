import { errorResponse, jsonResponse } from '@/server/http'
import { mlxStatus } from '@/server/mlx/service'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await mlxStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
