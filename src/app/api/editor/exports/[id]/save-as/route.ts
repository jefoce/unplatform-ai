import { saveExportWithDialog } from '@/server/editor/save-export'
import { errorResponse, type IdRouteContext, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/** Opens the save dialog of the system. The desktop app has its own and does not come here. */
export async function POST(request: Request, { params }: IdRouteContext): Promise<Response> {
  try {
    assertLocalRequest(request)
    const { id } = await params

    return jsonResponse(await saveExportWithDialog(id))
  } catch (error) {
    return errorResponse(error)
  }
}
