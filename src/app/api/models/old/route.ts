import { z } from 'zod'

import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { listOldModelFiles, removeOldModelFile } from '@/server/models/old-files'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const OldModelDeleteSchema = z.object({
  id: z.string().min(1),
})

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await listOldModelFiles())
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request)

    const parsed = OldModelDeleteSchema.safeParse(await readJsonBody(request))

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    await removeOldModelFile(parsed.data.id)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
