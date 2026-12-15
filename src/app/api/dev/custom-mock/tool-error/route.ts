import { z } from 'zod'

import { isCustomEndpointMockMode } from '@/server/config/mock-mode'
import { errorResponse, jsonError, zodError } from '@/server/http'
import { setMockToolError } from '@/server/providers/mock/custom-mock-state'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const BodySchema = z.object({
  message: z.string().min(1).nullable(),
})

/**
 * Makes mock tool runs fail with one raw error, or clears it. Dev and e2e only.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (!isCustomEndpointMockMode()) {
      return jsonError({ status: 404, error: 'Not found' })
    }

    const body = BodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    setMockToolError(body.data.message)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
