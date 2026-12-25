import { z } from 'zod'

import { MAX_SPEED, MIN_SPEED } from '@/core/editor/types'
import { serveEditorSound } from '@/server/editor/serve'
import { errorResponse, type PathRouteContext, zodError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const SpeedSchema = z.coerce.number().min(MIN_SPEED).max(MAX_SPEED).default(1)

/** Sound of a source for the preview mixer, read in parts. */
export async function GET(request: Request, { params }: PathRouteContext) {
  try {
    assertLocalRequest(request)
    const { ref } = await params
    const speed = SpeedSchema.safeParse(new URL(request.url).searchParams.get('speed') ?? undefined)

    if (!speed.success) {
      return zodError(speed.error)
    }

    return await serveEditorSound({ request, ref: ref.join('/'), speed: speed.data })
  } catch (error) {
    return errorResponse(error)
  }
}
