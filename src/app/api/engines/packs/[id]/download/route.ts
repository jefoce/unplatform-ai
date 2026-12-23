import { isNil } from 'lodash-es'

import {
  EnginePackIdSchema,
  enginePlatformKey,
  findEnginePack,
  isEnginePlatformSupported,
} from '@/core/engines/engine-pack'
import { ENGINE_PACK_UNAVAILABLE_NOTE } from '@/core/engines/engine-types'
import { queueEnginePackDownload } from '@/server/engines/download'
import { HttpError } from '@/server/errors'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export async function POST(request: Request, context: IdRouteContext) {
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

    const platform = enginePlatformKey(process.platform, process.arch)

    if (
      !isEnginePlatformSupported(platform) ||
      !(pack.platforms as readonly string[]).includes(platform)
    ) {
      throw new HttpError(400, ENGINE_PACK_UNAVAILABLE_NOTE)
    }

    return jsonResponse(await queueEnginePackDownload(pack))
  } catch (error) {
    return errorResponse(error)
  }
}
