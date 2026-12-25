import { EditRetryBodySchema } from '@/core/api/video'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { retryEdit } from '@/server/services/edit-retry'

/** Replaces a failed edit with a new paid run at the price the user agreed to. */
export async function POST(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params
    const body = EditRetryBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse(await retryEdit(id, body.data.expectedUsd), { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
