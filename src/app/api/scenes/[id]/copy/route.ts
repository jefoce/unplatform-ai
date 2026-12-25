import { errorResponse, type IdRouteContext, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { copyScene } from '@/server/services/scenes'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)

    const { id } = await params

    return jsonResponse(await copyScene(id), { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
