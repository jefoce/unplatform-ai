import { editorSoundAnalysis } from '@/server/editor/proxies'
import { errorResponse, jsonResponse, type PathRouteContext } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/** Beats and pauses of one source. */
export async function GET(request: Request, { params }: PathRouteContext) {
  try {
    assertLocalRequest(request)
    const { ref } = await params

    return jsonResponse(await editorSoundAnalysis(ref.join('/')))
  } catch (error) {
    return errorResponse(error)
  }
}
