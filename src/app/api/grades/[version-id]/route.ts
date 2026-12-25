import { errorResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { readGradeResponse } from '@/server/services/grade-routes'

export const dynamic = 'force-dynamic'

interface GradeRouteParams {
  'version-id': string
}

interface GradeRouteContext {
  params: Promise<GradeRouteParams>
}

/** Settings of one graded version. */
export async function GET(request: Request, context: GradeRouteContext) {
  try {
    assertLocalRequest(request)

    return await readGradeResponse(await context.params)
  } catch (error) {
    return errorResponse(error)
  }
}
