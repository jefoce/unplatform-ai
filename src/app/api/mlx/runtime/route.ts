import { errorResponse, jsonResponse } from '@/server/http'
import { installMlxEngine, mlxStatus, uninstallMlxEngine } from '@/server/mlx/service'
import { assertLocalRequest } from '@/server/request-guard'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    installMlxEngine()

    return jsonResponse(await mlxStatus())
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request)
    await uninstallMlxEngine()

    return jsonResponse(await mlxStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
