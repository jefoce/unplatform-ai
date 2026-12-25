import type { SceneLookupResult } from '@/core/api/scenes'
import { MAX_SCENE_BODY_BYTES } from '@/core/scene/clip'
import { SceneSettingsSchema } from '@/core/scene/scene-settings'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { findSceneRender, sceneHash } from '@/server/services/scenes'

export const dynamic = 'force-dynamic'

/** Takes whole settings, which are too long for a query. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const settings = SceneSettingsSchema.safeParse(
      await readJsonBody(request, MAX_SCENE_BODY_BYTES),
    )

    if (!settings.success) {
      return zodError(settings.error)
    }

    const upload = await findSceneRender(settings.data)

    return jsonResponse({ upload, hash: sceneHash(settings.data) } satisfies SceneLookupResult)
  } catch (error) {
    return errorResponse(error)
  }
}
