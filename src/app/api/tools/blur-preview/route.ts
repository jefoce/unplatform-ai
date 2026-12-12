import { BlurPreviewRequestSchema } from '@/core/tools/blur-background'
import { cancelledResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { delayBlurPreview } from '@/server/services/blur-preview-delay'
import { runBlurPreview } from '@/server/tools/blur-background/run'
import { toolErrorResponse } from '@/server/tools/common'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = BlurPreviewRequestSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await delayBlurPreview()

    const result = await runBlurPreview({ request: body.data, signal: request.signal })

    return jsonResponse(result)
  } catch (error) {
    if (request.signal.aborted) {
      return cancelledResponse()
    }

    return toolErrorResponse(error)
  }
}
