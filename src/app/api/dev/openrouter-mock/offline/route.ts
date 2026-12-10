import { z } from 'zod'

import { isMockMode } from '@/server/config/mock-mode'
import { errorResponse, jsonError, zodError } from '@/server/http'
import { setMockOpenRouterOffline } from '@/server/providers/mock/openrouter-mock-state'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const BodySchema = z.object({
  isOffline: z.boolean(),
})

/**
 * Switches the mock OpenRouter account between reachable and offline.
 * Dev and e2e only.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (!isMockMode()) {
      return jsonError({ status: 404, error: 'Not found' })
    }

    const body = BodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    setMockOpenRouterOffline(body.data.isOffline)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
