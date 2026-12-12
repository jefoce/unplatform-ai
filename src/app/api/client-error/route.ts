import { z } from 'zod'

import { errorResponse, zodError } from '@/server/http'
import { clientErrorLog } from '@/server/log-format'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const ClientErrorSchema = z.object({
  message: z.string().max(4000),
  stack: z.string().max(20_000).optional(),
  url: z.string().max(4000),
})

/**
 * Writes a caught client render error to the server log, so it is never invisible.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = ClientErrorSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    console.error('[client-error]', clientErrorLog(body.data))

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
