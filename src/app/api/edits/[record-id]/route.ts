import { isNil } from 'lodash-es'
import { z } from 'zod'

import { syncRecordEditSummary } from '@/server/edits/record-summary'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertNoPendingJobUsesRecord } from '@/server/jobs/record-delete-guard'
import { deleteEditStack, readEditStack } from '@/server/repos/edit-stacks'
import { assertLocalRequest } from '@/server/request-guard'
import { delayEditStack } from '@/server/services/edit-stack-delay'

export const dynamic = 'force-dynamic'

const ParamsSchema = z.object({ 'record-id': z.uuid() })

interface EditStackRouteParams {
  'record-id': string
}

interface EditStackRouteContext {
  params: Promise<EditStackRouteParams>
}

export async function GET(request: Request, context: EditStackRouteContext) {
  try {
    assertLocalRequest(request)
    const params = ParamsSchema.safeParse(await context.params)

    if (!params.success) {
      return zodError(params.error)
    }

    const { 'record-id': recordId } = params.data

    await delayEditStack()

    const stack = await readEditStack(recordId)

    if (isNil(stack)) {
      throw new HttpError(404, 'Edit stack not found')
    }

    return jsonResponse(stack)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request, context: EditStackRouteContext) {
  try {
    assertLocalRequest(request)
    const params = ParamsSchema.safeParse(await context.params)

    if (!params.success) {
      return zodError(params.error)
    }

    const { 'record-id': recordId } = params.data

    await assertNoPendingJobUsesRecord({ recordId })
    await deleteEditStack(recordId)
    await syncRecordEditSummary(recordId)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
