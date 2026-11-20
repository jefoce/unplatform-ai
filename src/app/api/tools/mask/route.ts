import { z } from 'zod'

import { MAX_PROVIDER_B64_CHARS } from '@/core/constants'
import { MASK_APPLY_MODES, MASK_LIMIT } from '@/core/tools/mask/masks'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { applyMaskToVersion } from '@/server/tools/mask/apply'
import { attachMasksToVersion } from '@/server/tools/mask/attach'

export const dynamic = 'force-dynamic'

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'

const MaskDataUrlSchema = z.string().startsWith(PNG_DATA_URL_PREFIX).max(MAX_PROVIDER_B64_CHARS)

const MaskBaseSchema = z.object({
  recordId: z.uuid(),
  versionId: z.uuid().nullable(),
})

const MaskApplyBodySchema = z.union([
  MaskBaseSchema.extend({
    mode: z.enum(MASK_APPLY_MODES).default('keep'),
    mask: MaskDataUrlSchema,
  }),
  MaskBaseSchema.extend({
    mode: z.literal('attach'),
    masks: z.array(MaskDataUrlSchema).max(MASK_LIMIT),
  }),
])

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

    const bodyData = parsed.data

    if (bodyData.mode === 'attach') {
      const result = await attachMasksToVersion({
        recordId: bodyData.recordId,
        versionId: bodyData.versionId,
        masks: bodyData.masks.map(decodeMask),
      })

      return jsonResponse(result)
    }

    const result = await applyMaskToVersion({
      recordId: bodyData.recordId,
      versionId: bodyData.versionId,
      mask: decodeMask(bodyData.mask),
      mode: bodyData.mode,
    })

    return jsonResponse(result, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
