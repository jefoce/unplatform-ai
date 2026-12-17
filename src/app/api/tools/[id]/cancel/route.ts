import { isNil } from 'lodash-es'

import { HttpError } from '@/server/errors'
import { errorResponse, type IdRouteContext } from '@/server/http'
import { cancelTool } from '@/server/jobs/tool-queue'
import { getTool } from '@/server/repos/tools'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params
    const record = await getTool(id)

    if (isNil(record)) {
      throw new HttpError(404, 'Tool not found')
    }

    await cancelTool(id)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
