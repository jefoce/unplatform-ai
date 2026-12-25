import { ScenePatchSchema } from '@/core/schemas/scene-record'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { deleteScene, patchScene, requireSceneItem } from '@/server/services/scenes'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)

    const { id } = await params

    return jsonResponse(await requireSceneItem(id))
  } catch (error) {
    return errorResponse(error)
  }
}

export async function PATCH(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)

    const { id } = await params
    const patch = ScenePatchSchema.safeParse(await readJsonBody(request))

    if (!patch.success) {
      return zodError(patch.error)
    }

    return jsonResponse(await patchScene(id, patch.data))
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)

    const { id } = await params

    await deleteScene(id)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
