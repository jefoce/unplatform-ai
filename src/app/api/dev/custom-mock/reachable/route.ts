import { z } from 'zod'

import { isCustomEndpointMockMode } from '@/server/config/mock-mode'
import { errorResponse, jsonError, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { setMockEndpointReachable } from '@/server/services/custom-mock-control'

export const dynamic = 'force-dynamic'

const BodySchema = z.object({
  id: z.string().min(1),
  isReachable: z.boolean().optional(),
  isChecking: z.boolean().default(false),
  isEmpty: z.boolean().optional(),
})

/**
 * Switches one demo endpoint between ready and unreachable. Dev and e2e only.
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

    const { id, isReachable, isChecking, isEmpty } = body.data

    setMockEndpointReachable({ id, isReachable, isChecking, isEmpty })

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
