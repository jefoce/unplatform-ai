import { EDITOR_TITLE_MAX_BYTES } from '@/core/editor/limits'
import { saveTitlePicture } from '@/server/editor/title-pictures'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse } from '@/server/http'
import { assertLocalRequest, readCappedBytes } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/** Takes one title the webview has drawn, as a PNG, and answers with its name. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const png = await readCappedBytes({
      request,
      capBytes: EDITOR_TITLE_MAX_BYTES,
      missingError: new HttpError(400, 'A PNG is required'),
    })

    return jsonResponse({ name: await saveTitlePicture(png) })
  } catch (error) {
    return errorResponse(error)
  }
}
