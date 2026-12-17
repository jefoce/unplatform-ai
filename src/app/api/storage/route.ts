import { errorResponse, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { scanStorage } from '@/server/services/storage-scan'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await scanStorage())
  } catch (error) {
    return errorResponse(error)
  }
}
