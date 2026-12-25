import { type EditorProjectView, SentProjectSchema } from '@/core/editor/api'
import { EDITOR_MAX_BODY_BYTES } from '@/core/editor/limits'
import { editorBodyError } from '@/server/editor/body-error'
import {
  deleteEditorProject,
  getEditorProject,
  missingRefs,
  saveEditorProject,
} from '@/server/editor/projects'
import { errorResponse, type IdRouteContext, jsonError, jsonResponse } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params
    const project = await getEditorProject(id)

    return jsonResponse({
      project,
      missingRefs: await missingRefs(project),
    } satisfies EditorProjectView)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function PUT(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params
    const body = SentProjectSchema.safeParse(await readJsonBody(request, EDITOR_MAX_BODY_BYTES))

    if (!body.success) {
      return editorBodyError(body.error)
    }

    if (body.data.id !== id) {
      return jsonError({ status: 400, error: 'Project id does not match' })
    }

    await saveEditorProject(body.data)

    return jsonResponse(body.data)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request, { params }: IdRouteContext) {
  try {
    assertLocalRequest(request)
    const { id } = await params

    await deleteEditorProject(id)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
