import { z } from 'zod'

import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { MOCK_BODY_KINDS, MOCK_BODY_PROVIDERS, mockRequestBody } from '@/server/services/mock-body'

export const dynamic = 'force-dynamic'

const MockBodyQuerySchema = z.object({
  provider: z.enum(MOCK_BODY_PROVIDERS),
  kind: z.enum(MOCK_BODY_KINDS),
})

/** Returns the last body a mock provider sent. Dev and e2e only. */
export async function GET(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (process.env.E2E !== '1') {
      return jsonError({ status: 404, error: 'Not found' })
    }

    const parsed = MockBodyQuerySchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    )

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    return jsonResponse(mockRequestBody(parsed.data.provider, parsed.data.kind))
  } catch (error) {
    return errorResponse(error)
  }
}
