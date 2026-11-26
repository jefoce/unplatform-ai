import { errorResponse, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { listCleanUpToolEntries } from '@/server/tools/clean-up/engines'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    const entries = await listCleanUpToolEntries()

    return jsonResponse(entries)
  } catch (error) {
    return errorResponse(error)
  }
}
