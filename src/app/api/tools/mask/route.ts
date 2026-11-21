import { z } from 'zod'

import { MaskPngDataUrlSchema } from '@/core/api/image'
import { MASK_APPLY_MODES, MASK_LIMIT } from '@/core/tools/mask/masks'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { applyMaskToVersion } from '@/server/tools/mask/apply'
import { attachMasksToVersion } from '@/server/tools/mask/attach'
import { decodeMaskDataUrl } from '@/server/tools/mask/upload'

export const dynamic = 'force-dynamic'

const MaskBaseSchema = z.object({
  recordId: z.uuid(),
  versionId: z.uuid().nullable(),
})

const MaskApplyBodySchema = z.union([
  MaskBaseSchema.extend({
    mode: z.enum(MASK_APPLY_MODES).default('keep'),
    mask: MaskPngDataUrlSchema,
  }),
  MaskBaseSchema.extend({
    mode: z.literal('attach'),
    masks: z.array(MaskPngDataUrlSchema).max(MASK_LIMIT),
  }),
])

function decodeMask(dataUrl: string): Buffer {
  const mask = decodeMaskDataUrl(dataUrl)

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
