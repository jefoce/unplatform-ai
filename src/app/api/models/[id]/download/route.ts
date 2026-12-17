import { isNil } from 'lodash-es'

import { ModelIdSchema } from '@/core/models/model-schema'
import { HttpError } from '@/server/errors'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { queueModelDownload } from '@/server/models/download'
import { findBuiltinModel } from '@/server/models/manifest'
import { assertLocalRequest } from '@/server/request-guard'

export async function POST(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)

    const { id } = await context.params
    const parsed = ModelIdSchema.safeParse(id)

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    const model = findBuiltinModel(parsed.data)

    if (isNil(model)) {
      throw new HttpError(404, 'Model not found')
    }

    return jsonResponse(await queueModelDownload(model), { status: 202 })
  } catch (error) {
    return errorResponse(error)
  }
}
