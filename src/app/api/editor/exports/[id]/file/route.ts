import { serveExportFile } from '@/server/editor/serve'
import { errorResponse, type IdRouteContext } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params

    return await serveExportFile(request, id)
  } catch (error) {
    return errorResponse(error)
  }
}
