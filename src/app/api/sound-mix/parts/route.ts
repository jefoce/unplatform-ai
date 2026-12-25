import { SoundTargetSchema } from '@/core/sound-mix/api'
import { eventStream } from '@/server/editor/event-stream'
import { errorResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { soundMixParts } from '@/server/sound-mix/sound-mix'

export const dynamic = 'force-dynamic'

/** Splits the sound of a file for the preview. Nothing about the file changes. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const target = SoundTargetSchema.safeParse(await readJsonBody(request))

    if (!target.success) {
      return zodError(target.error)
    }

    return eventStream(request, (run) => {
      return soundMixParts({ ...run, target: target.data })
    })
  } catch (error) {
    return errorResponse(error)
  }
}
