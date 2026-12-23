import { errorResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { deleteEditVersion, type EditVersionRouteContext } from '@/server/services/edit-versions'

export const dynamic = 'force-dynamic'

export async function DELETE(request: Request, context: EditVersionRouteContext) {
  try {
    assertLocalRequest(request)

    return await deleteEditVersion(request, context)
  } catch (error) {
    return errorResponse(error)
  }
}
