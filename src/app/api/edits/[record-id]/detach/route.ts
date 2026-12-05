import { z } from 'zod'

import { detachEditVersion } from '@/server/edits/detach'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const ParamsSchema = z.object({ 'record-id': z.uuid() })
const DetachBodySchema = z.object({ versionId: z.uuid() })

interface EditDetachParams {
  'record-id': string
}

interface EditDetachRouteContext {
  params: Promise<EditDetachParams>
}

export async function POST(request: Request, context: EditDetachRouteContext) {
  try {
    assertLocalRequest(request)
    const params = ParamsSchema.safeParse(await context.params)

    if (!params.success) {
      return zodError(params.error)
    }

    const body = DetachBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const recordId = await detachEditVersion({
      recordId: params.data['record-id'],
      versionId: body.data.versionId,
    })

    return jsonResponse({ recordId })
  } catch (error) {
    return errorResponse(error)
  }
}
