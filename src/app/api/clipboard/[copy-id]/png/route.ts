import { z } from 'zod'

import { errorResponse, zodError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { clipboardPngResponse } from '@/server/services/clipboard'

export const dynamic = 'force-dynamic'

const ParamsSchema = z.object({ 'copy-id': z.uuid() })

interface ClipboardPngRouteParams {
  'copy-id': string
}

interface ClipboardPngRouteContext {
  params: Promise<ClipboardPngRouteParams>
}

export async function GET(request: Request, context: ClipboardPngRouteContext) {
  try {
    assertLocalRequest(request)
    const params = ParamsSchema.safeParse(await context.params)

    if (!params.success) {
      return zodError(params.error)
    }

    return await clipboardPngResponse({ copyId: params.data['copy-id'], request })
  } catch (error) {
    return errorResponse(error)
  }
}
