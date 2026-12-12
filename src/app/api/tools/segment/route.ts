import { ToolSegmentResultSchema, ToolSegmentSchema } from '@/core/api/tools'
import { TOOL_SEGMENT_TIMEOUT_MS } from '@/core/constants'
import { HttpError } from '@/server/errors'
import { jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { toolErrorResponse } from '@/server/tools/common'
import { runToolSegmenter } from '@/server/tools/segmenter'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = ToolSegmentSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const signal = AbortSignal.timeout(TOOL_SEGMENT_TIMEOUT_MS)

    const result = await runToolSegmenter({
      source: body.data.source,
      inputs: body.data.inputs,
      signal,
    }).catch((error: unknown) => {
      if (signal.aborted) {
        throw new HttpError(504, 'Segmentation took too long')
      }

      throw error
    })

    return jsonResponse(ToolSegmentResultSchema.parse(result))
  } catch (error) {
    return toolErrorResponse(error)
  }
}
