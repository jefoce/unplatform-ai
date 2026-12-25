import { SplitBodySchema } from '@/core/editor/api'
import { eventStream } from '@/server/editor/event-stream'
import { splitSound } from '@/server/editor/split-sound'
import { errorResponse, type PathRouteContext, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/** Splits a part of a source into voice, music and effects, or into song parts. */
export async function POST(request: Request, { params }: PathRouteContext) {
  try {
    assertLocalRequest(request)
    const { ref } = await params
    const body = SplitBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return eventStream(request, (run) => {
      return splitSound(ref.join('/'), { ...run, body: body.data })
    })
  } catch (error) {
    return errorResponse(error)
  }
}
