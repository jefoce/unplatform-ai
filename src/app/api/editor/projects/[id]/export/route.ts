import { EditorExportBodySchema } from '@/core/editor/api'
import { EDITOR_MAX_BODY_BYTES } from '@/core/editor/limits'
import { editorBodyError } from '@/server/editor/body-error'
import { startExport } from '@/server/editor/export-jobs'
import { errorResponse, type IdRouteContext, jsonError, jsonResponse } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params

    const body = EditorExportBodySchema.safeParse(
      await readJsonBody(request, EDITOR_MAX_BODY_BYTES),
    )

    if (!body.success) {
      return editorBodyError(body.error)
    }

    if (body.data.project.id !== id) {
      return jsonError({ status: 400, error: 'Project id does not match' })
    }

    return jsonResponse(await startExport(body.data), { status: 202 })
  } catch (error) {
    return errorResponse(error)
  }
}
