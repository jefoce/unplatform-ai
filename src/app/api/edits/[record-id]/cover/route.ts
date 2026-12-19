import { errorResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { type EditCoverRouteContext, patchEditCover } from '@/server/services/edit-versions'

export const dynamic = 'force-dynamic'

export async function PATCH(request: Request, context: EditCoverRouteContext) {
  try {
    assertLocalRequest(request)

    return await patchEditCover(request, context)
  } catch (error) {
    return errorResponse(error)
  }
}
