import { errorResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { listLooksResponse, saveLookResponse } from '@/server/services/grade-routes'

export const dynamic = 'force-dynamic'

/** Looks the user saved. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return await listLooksResponse()
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    return await saveLookResponse(request)
  } catch (error) {
    return errorResponse(error)
  }
}
