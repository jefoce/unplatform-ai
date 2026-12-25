import { CleanUpApplyRequestSchema } from '@/core/tools/clean-up-preview'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { applyCleanUpPreview } from '@/server/services/clean-up-apply'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = CleanUpApplyRequestSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const result = await applyCleanUpPreview({ request: body.data, signal: request.signal })

    return jsonResponse(result)
  } catch (error) {
    return errorResponse(error)
  }
}
