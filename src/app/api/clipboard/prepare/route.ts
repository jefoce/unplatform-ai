import { ClipboardPrepareBodySchema } from '@/core/clipboard'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { prepareClipboardCopy } from '@/server/services/clipboard'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const parsed = ClipboardPrepareBodySchema.safeParse(await readJsonBody(request))

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    return jsonResponse(await prepareClipboardCopy(parsed.data))
  } catch (error) {
    return errorResponse(error)
  }
}
