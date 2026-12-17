import { errorResponse, jsonError, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { readLeakCounters } from '@/server/services/leak-counters'

export const dynamic = 'force-dynamic'

/**
 * File descriptor and resource counts for the leak e2e. E2E only.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (process.env.E2E !== '1') {
      return jsonError({ status: 404, error: 'Not found' })
    }

    return jsonResponse(await readLeakCounters())
  } catch (error) {
    return errorResponse(error)
  }
}
