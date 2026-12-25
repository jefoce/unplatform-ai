import { cancelExport, exportJob } from '@/server/editor/export-jobs'
import { errorResponse, type IdRouteContext, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params

    return jsonResponse(exportJob(id))
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params

    return jsonResponse(cancelExport(id))
  } catch (error) {
    return errorResponse(error)
  }
}
