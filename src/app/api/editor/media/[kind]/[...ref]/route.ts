import { isOneOf } from '@/core/guards'
import { EDITOR_MEDIA_KINDS } from '@/server/editor/proxies'
import { serveEditorMedia } from '@/server/editor/serve'
import { errorResponse, jsonError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

interface EditorMediaPath {
  kind: string
  ref: string[]
}

interface EditorMediaContext {
  params: Promise<EditorMediaPath>
}

/** Preview files. The first request waits until the file is built. */
export async function GET(request: Request, { params }: EditorMediaContext) {
  try {
    assertLocalRequest(request)
    const { kind, ref } = await params

    if (!isOneOf(EDITOR_MEDIA_KINDS, kind)) {
      return jsonError({ status: 400, error: 'Unknown media kind' })
    }

    return await serveEditorMedia({ request, kind, ref: ref.join('/') })
  } catch (error) {
    return errorResponse(error)
  }
}
