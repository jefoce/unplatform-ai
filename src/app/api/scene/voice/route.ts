import { isNil } from 'lodash-es'

import { VoiceLineSchema } from '@/core/scene/voice-line'
import { toolErrorBody } from '@/core/tools/tool-errors'
import { cancelledResponse, errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { speakSceneLine } from '@/server/services/scene-speech'

export const dynamic = 'force-dynamic'

/** Speaks a typed line. The answer is a normal audio upload. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const line = VoiceLineSchema.safeParse(await readJsonBody(request))

    if (!line.success) {
      return zodError(line.error)
    }

    return jsonResponse(await speakSceneLine(line.data, request.signal))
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
