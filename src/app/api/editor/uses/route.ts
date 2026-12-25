import { SourceQuerySchema } from '@/core/editor/api'
import { projectsUsing } from '@/server/editor/source-uses'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/** Timeline projects that would lose a clip. Asked before something is deleted. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = SourceQuerySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse(await projectsUsing(body.data))
  } catch (error) {
    return errorResponse(error)
  }
}
