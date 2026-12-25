import { SoundMixBodySchema } from '@/core/sound-mix/api'
import { eventStream } from '@/server/editor/event-stream'
import { errorResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { saveSoundMix } from '@/server/sound-mix/sound-mix'

export const dynamic = 'force-dynamic'

/** Saves how loud voice, music and effects of a file are, and reports progress on the way. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = SoundMixBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return eventStream(request, (run) => {
      return saveSoundMix({ ...run, ...body.data })
    })
  } catch (error) {
    return errorResponse(error)
  }
}
