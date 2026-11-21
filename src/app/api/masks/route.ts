import { z } from 'zod'

import { MaskPngDataUrlSchema } from '@/core/api/image'
import { MASK_LIMIT } from '@/core/tools/mask/masks'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { removeMaskPng, writeMaskPng } from '@/server/masks/files'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

const MaskSaveSchema = z.object({
  pngs: z.array(MaskPngDataUrlSchema).min(1).max(MASK_LIMIT),
})

const MaskDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).max(MASK_LIMIT),
})

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MaskSaveSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const ids = await Promise.all(body.data.pngs.map(writeMaskPng))

    return jsonResponse({ ids }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MaskDeleteSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await Promise.all(body.data.ids.map(removeMaskPng))

    return jsonResponse({})
  } catch (error) {
    return errorResponse(error)
  }
}
