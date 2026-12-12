import { errorResponse, jsonResponse } from '@/server/http'
import { listBuiltinModels } from '@/server/models/manifest'
import { listModelViews } from '@/server/models/status'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await listModelViews(listBuiltinModels()))
  } catch (error) {
    return errorResponse(error)
  }
}
