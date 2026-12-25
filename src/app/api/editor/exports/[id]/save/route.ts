import { z } from 'zod'

import { saveExportFile } from '@/server/editor/export-jobs'
import { errorResponse, type IdRouteContext, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const BodySchema = z.object({
  path: z.string().trim().min(1),
})

/** Second try for a finished export whose place could not be written to. */
export async function POST(request: Request, { params }: IdRouteContext): Promise<Response> {
  try {
    assertLocalRequest(request)
    const { id } = await params
    const body = BodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse(await saveExportFile(id, body.data.path))
  } catch (error) {
    return errorResponse(error)
  }
}
