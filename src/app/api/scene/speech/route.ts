import { isNil } from 'lodash-es'

import { SPEECH_MAX_BYTES } from '@/core/scene/speech'
import { toolErrorBody } from '@/core/tools/tool-errors'
import { HttpError } from '@/server/errors'
import { cancelledResponse, errorResponse, jsonResponse } from '@/server/http'
import { assertLocalRequest, readCappedBytes } from '@/server/request-guard'
import { speakScene } from '@/server/services/scene-speech'

export const dynamic = 'force-dynamic'

/** Mouth movement for a voice. The body is mono float samples at 16 kHz. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const samples = await readCappedBytes({
      request,
      capBytes: SPEECH_MAX_BYTES,
      missingError: new HttpError(400, 'No voice provided'),
    })

    return jsonResponse(await speakScene({ samples, signal: request.signal }))
  } catch (error) {
    if (request.signal.aborted) {
      return cancelledResponse()
    }

    const body = toolErrorBody(error)

    if (!isNil(body)) {
      return jsonResponse(body, { status: 409 })
    }

    return errorResponse(error)
  }
}
