import { errorResponse, jsonError, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { runMaskCompositeBench } from '@/server/services/mask-composite-bench'

export const dynamic = 'force-dynamic'

/** Runs the 2K Natural mask composite three times. E2E only. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (process.env.E2E !== '1') {
      return jsonError({ status: 404, error: 'Not found' })
    }

    return jsonResponse(await runMaskCompositeBench())
  } catch (error) {
    return errorResponse(error)
  }
}
