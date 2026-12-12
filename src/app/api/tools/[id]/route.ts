import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { TOOL_ACTIVE_STATUSES } from '@/core/tools/tool-types'
import { HttpError } from '@/server/errors'
import { errorResponse, type IdRouteContext, jsonResponse } from '@/server/http'
import { cancelTool } from '@/server/jobs/tool-queue'
import { deleteTool, getTool } from '@/server/repos/tools'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params
    const record = await getTool(id)

    if (isNil(record)) {
      throw new HttpError(404, 'Tool not found')
    }

    return jsonResponse(record)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await context.params
    const record = await getTool(id)

    if (isNil(record)) {
      throw new HttpError(404, 'Tool not found')
    }

    if (isOneOf(TOOL_ACTIVE_STATUSES, record.status)) {
      await cancelTool(id)
    }

    await deleteTool(id)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
