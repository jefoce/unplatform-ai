import { SceneRenderQuerySchema } from '@/core/schemas/scene-record'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { enqueueSceneRender } from '@/server/services/scene-renders'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const query = SceneRenderQuerySchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    )

    if (!query.success) {
      return zodError(query.error)
    }

    const item = await enqueueSceneRender({
      body: request.body,
      query: query.data,
      signal: request.signal,
    })

    return jsonResponse(item, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
