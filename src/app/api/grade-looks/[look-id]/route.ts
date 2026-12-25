import { errorResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { removeLookResponse } from '@/server/services/grade-routes'

export const dynamic = 'force-dynamic'

interface LookRouteParams {
  'look-id': string
}

interface LookRouteContext {
  params: Promise<LookRouteParams>
}

export async function DELETE(request: Request, context: LookRouteContext) {
  try {
    assertLocalRequest(request)

    return await removeLookResponse(await context.params)
  } catch (error) {
    return errorResponse(error)
  }
}
