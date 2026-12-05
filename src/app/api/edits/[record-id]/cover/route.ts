import { isNil } from 'lodash-es'
import { z } from 'zod'

import { setEditCover } from '@/core/edits/version-tree'
import { syncRecordEditSummary } from '@/server/edits/record-summary'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { readEditStack, updateEditStack } from '@/server/repos/edit-stacks'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const ParamsSchema = z.object({ 'record-id': z.uuid() })
const CoverBodySchema = z.object({ coverId: z.uuid() })

interface EditCoverRouteParams {
  'record-id': string
}

interface EditCoverRouteContext {
  params: Promise<EditCoverRouteParams>
}

export async function PATCH(request: Request, context: EditCoverRouteContext) {
  try {
    assertLocalRequest(request)
    const params = ParamsSchema.safeParse(await context.params)

    if (!params.success) {
      return zodError(params.error)
    }

    const body = CoverBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const { 'record-id': recordId } = params.data
    const { coverId } = body.data
    const stack = await readEditStack(recordId)

    if (isNil(stack)) {
      throw new HttpError(404, 'Edit stack not found')
    }

    const version = stack.versions.find((entry) => {
      return entry.id === coverId
    })

    if (isNil(version)) {
      throw new HttpError(400, 'Version not found')
    }

    const next = await updateEditStack(recordId, (current) => {
      return setEditCover(current, coverId)
    })

    if (isNil(next)) {
      throw new HttpError(400, 'Only a completed version can be the cover')
    }

    await syncRecordEditSummary(recordId)

    return jsonResponse(next)
  } catch (error) {
    return errorResponse(error)
  }
}
