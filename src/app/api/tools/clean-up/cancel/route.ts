import { CleanUpCancelRequestSchema } from '@/core/tools/clean-up-preview'
import { errorResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { cancelCleanUpPreview } from '@/server/tools/clean-up/preview'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = CleanUpCancelRequestSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await cancelCleanUpPreview({ request: body.data })

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
