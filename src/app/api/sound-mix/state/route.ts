import { SoundTargetSchema } from '@/core/sound-mix/api'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { soundMixState } from '@/server/sound-mix/sound-mix'

export const dynamic = 'force-dynamic'

/** The mix a file has now, and whether it has sound at all. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const target = SoundTargetSchema.safeParse(await readJsonBody(request))

    if (!target.success) {
      return zodError(target.error)
    }

    return jsonResponse(await soundMixState(target.data))
  } catch (error) {
    return errorResponse(error)
  }
}
