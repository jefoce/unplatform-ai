import { EditorPreviewBodySchema } from '@/core/editor/api'
import { EDITOR_MAX_BODY_BYTES } from '@/core/editor/limits'
import { editorBodyError } from '@/server/editor/body-error'
import { renderPreviewPiece } from '@/server/editor/preview-piece'
import { cancelledResponse, errorResponse } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/** Finished picture of a few seconds, for the preview memory. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const body = EditorPreviewBodySchema.safeParse(
      await readJsonBody(request, EDITOR_MAX_BODY_BYTES),
    )

    if (!body.success) {
      return editorBodyError(body.error)
    }

    const video = await renderPreviewPiece(body.data, request.signal)

    return new Response(new Uint8Array(video), {
      headers: { 'content-type': 'video/mp4', 'cache-control': 'no-store' },
    })
  } catch (error) {
    if (request.signal.aborted) {
      return cancelledResponse()
    }

    return errorResponse(error)
  }
}
