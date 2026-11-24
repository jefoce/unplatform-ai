import { CleanUpRequestSchema } from '@/core/tools/clean-up'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { cleanUpAvailability } from '@/server/tools/clean-up/engines'
import { runCleanUp } from '@/server/tools/clean-up/run'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = CleanUpRequestSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const availability = await cleanUpAvailability()

    if (!availability.enabled) {
      throw new HttpError(409, availability.reason ?? 'Clean up is unavailable')
    }

    const result = await runCleanUp({ request: body.data })

    return jsonResponse(result)
  } catch (error) {
    return errorResponse(error)
  }
}
