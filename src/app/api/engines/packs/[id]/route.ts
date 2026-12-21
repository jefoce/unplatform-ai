import { isNil } from 'lodash-es'

import { EnginePackIdSchema, findEnginePack } from '@/core/engines/engine-pack'
import { removeEnginePack } from '@/server/engines/download'
import { HttpError } from '@/server/errors'
import { errorResponse, type IdRouteContext, zodError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export async function DELETE(request: Request, context: IdRouteContext) {
  try {
    assertLocalRequest(request)

    const { id } = await context.params
    const parsed = EnginePackIdSchema.safeParse(id)

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    const pack = findEnginePack(parsed.data)

    if (isNil(pack)) {
      throw new HttpError(404, 'Engine pack not found')
    }

    await removeEnginePack(pack)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
