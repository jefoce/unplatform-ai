import { isNil } from 'lodash-es'

import { TOOL_CANCEL_UNCONFIRMED_MESSAGE } from '@/core/tools/tool-types'
import { HttpError } from '@/server/errors'
import { errorResponse, type IdRouteContext, jsonResponse } from '@/server/http'
import { deleteToolWhenIdle } from '@/server/jobs/tool-delete'
import { getTool } from '@/server/repos/tools'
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
    const result = await deleteToolWhenIdle(id)

    if (result === 'not_found') {
      throw new HttpError(404, 'Tool not found')
    }

    if (result === 'unconfirmed') {
      throw new HttpError(409, TOOL_CANCEL_UNCONFIRMED_MESSAGE)
    }

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
