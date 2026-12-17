import { isNil } from 'lodash-es'

import { ModelIdSchema } from '@/core/models/model-schema'
import { HttpError } from '@/server/errors'
import { errorResponse, type IdRouteContext, zodError } from '@/server/http'
import { findBuiltinModel } from '@/server/models/manifest'
import { clearModelDownloadState, isModelDownloading } from '@/server/models/status'
import { deleteModelFiles } from '@/server/models/store'
import { assertLocalRequest } from '@/server/request-guard'

export async function DELETE(request: Request, context: IdRouteContext) {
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

    if (isModelDownloading(model.id)) {
      throw new HttpError(409, 'Model is downloading')
    }

    await deleteModelFiles(model)
    clearModelDownloadState(model.id)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
