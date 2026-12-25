import { SCENE_FRAME_MAX_BYTES } from '@/core/scene/clip'
import { SceneStillQuerySchema } from '@/core/schemas/scene-record'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readCappedBytes } from '@/server/request-guard'
import { storeSceneStill } from '@/server/services/scene-renders'

export const dynamic = 'force-dynamic'

/** One PNG picture as the body. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const query = SceneStillQuerySchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    )

    if (!query.success) {
      return zodError(query.error)
    }

    const bytes = await readCappedBytes({
      request,
      capBytes: SCENE_FRAME_MAX_BYTES,
      missingError: new HttpError(400, 'No picture provided'),
    })

    return jsonResponse(await storeSceneStill({ ...query.data, bytes }), { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
