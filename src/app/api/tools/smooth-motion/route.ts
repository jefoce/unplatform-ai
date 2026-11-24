import { SmoothMotionRequestSchema } from '@/core/tools/smooth-motion'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { smoothMotionAvailability } from '@/server/tools/smooth-motion/models'
import { runSmoothMotion } from '@/server/tools/smooth-motion/run'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = SmoothMotionRequestSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const availability = await smoothMotionAvailability()

    if (!availability.enabled) {
      throw new HttpError(409, availability.reason ?? 'Smooth motion is unavailable')
    }

    const result = await runSmoothMotion({ request: body.data, signal: request.signal })

    return jsonResponse(result)
  } catch (error) {
    return errorResponse(error)
  }
}
