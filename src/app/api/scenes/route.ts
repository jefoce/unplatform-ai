import type { SceneListResult } from '@/core/api/scenes'
import { MAX_SCENE_BODY_BYTES } from '@/core/scene/clip'
import { SceneSaveSchema } from '@/core/schemas/scene-record'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { listSceneItems, saveScene } from '@/server/services/scenes'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse({ items: await listSceneItems() } satisfies SceneListResult)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const body = SceneSaveSchema.safeParse(await readJsonBody(request, MAX_SCENE_BODY_BYTES))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse(await saveScene(body.data), { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
