import { R2ConnectBodySchema } from '@/core/api/connections'
import { connectR2 } from '@/server/connections/r2'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReady } from '@/server/secrets'

/** Sets up R2 with a pasted token. The token is used here once and never saved. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = R2ConnectBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await secretsReady()

    return jsonResponse(await connectR2(body.data))
  } catch (error) {
    return errorResponse(error)
  }
}
