import { z } from 'zod'

import { MAX_PROVIDER_B64_CHARS } from '@/core/constants'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { applyMaskToVersion } from '@/server/tools/mask/apply'

export const dynamic = 'force-dynamic'

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'

const MaskApplyBodySchema = z.object({
  recordId: z.uuid(),
  versionId: z.uuid().nullable(),
  mask: z.string().startsWith(PNG_DATA_URL_PREFIX).max(MAX_PROVIDER_B64_CHARS),
})

function decodeMask(dataUrl: string): Buffer {
  const encoded = dataUrl.slice(PNG_DATA_URL_PREFIX.length)
  const mask = Buffer.from(encoded, 'base64')

  if (mask.length === 0) {
    throw new HttpError(400, 'Mask image is empty')
  }

  return mask
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const body = await readJsonBody(request)
    const parsed = MaskApplyBodySchema.safeParse(body)

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    const result = await applyMaskToVersion({
      recordId: parsed.data.recordId,
      versionId: parsed.data.versionId,
      mask: decodeMask(parsed.data.mask),
    })

    return jsonResponse(result, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
