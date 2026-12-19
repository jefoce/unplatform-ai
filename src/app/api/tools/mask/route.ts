import { isEmpty } from 'lodash-es'
import { z } from 'zod'

import { MaskPngDataUrlSchema } from '@/core/api/image'
import { MASK_LIMIT } from '@/core/constants'
import { HttpError } from '@/server/errors'
import { jsonResponse, zodError } from '@/server/http'
import { decodeMaskDataUrl } from '@/server/media/mask-wire'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { assertToolAvailable } from '@/server/tools/availability'
import { toolErrorResponse } from '@/server/tools/common'
import { attachMasksToVersion } from '@/server/tools/mask/attach'

export const dynamic = 'force-dynamic'

const MaskSetBodySchema = z.object({
  recordId: z.uuid(),
  versionId: z.uuid().nullable(),
  masks: z.array(MaskPngDataUrlSchema).max(MASK_LIMIT),
})

function decodeMask(dataUrl: string): Buffer {
  const mask = decodeMaskDataUrl(dataUrl)

  if (isEmpty(mask)) {
    throw new HttpError(400, 'Mask image is empty')
  }

  return mask
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    const body = await readJsonBody(request)
    const parsed = MaskSetBodySchema.safeParse(body)

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    await assertToolAvailable({
      kind: 'mask',
      recordId: parsed.data.recordId,
      versionId: parsed.data.versionId,
      isVideo: false,
      scale: null,
    })

    const result = await attachMasksToVersion({
      recordId: parsed.data.recordId,
      versionId: parsed.data.versionId,
      masks: parsed.data.masks.map(decodeMask),
    })

    return jsonResponse(result)
  } catch (error) {
    return toolErrorResponse(error)
  }
}
