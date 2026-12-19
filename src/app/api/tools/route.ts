import { errorResponse, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { createToolFromRequest } from '@/server/services/tools-create'
import { listToolRecords } from '@/server/services/tools-list'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await listToolRecords())
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    return await createToolFromRequest(request)
  } catch (error) {
    return errorResponse(error)
  }
}
