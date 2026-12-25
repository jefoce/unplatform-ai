import { eventStream } from '@/server/editor/event-stream'
import { sourceWords } from '@/server/editor/speech'
import { errorResponse, type PathRouteContext } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/** Spoken words of a source, with progress while the model listens. */
export async function POST(request: Request, { params }: PathRouteContext) {
  try {
    assertLocalRequest(request)
    const { ref } = await params

    return eventStream(request, (run) => {
      return sourceWords(ref.join('/'), run)
    })
  } catch (error) {
    return errorResponse(error)
  }
}
