import { BlurPreviewRequestSchema } from '@/core/tools/blur-background'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { depthAvailability } from '@/server/tools/blur-background/depth'
import { runBlurPreview } from '@/server/tools/blur-background/run'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = BlurPreviewRequestSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const availability = await depthAvailability()

    if (!availability.enabled) {
      throw new HttpError(409, availability.reason ?? 'Blur background is unavailable')
    }

    const result = await runBlurPreview({ request: body.data })

    return jsonResponse(result)
  } catch (error) {
    return errorResponse(error)
  }
}
