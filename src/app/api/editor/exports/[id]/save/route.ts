import { z } from 'zod'

import { saveExportFile } from '@/server/editor/save-export'
import { errorResponse, type IdRouteContext } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { runExportOne } from '@/server/services/export-service'

export const dynamic = 'force-dynamic'

const BodySchema = z.object({
  path: z.string().trim().min(1),
})

/** Copies a finished export to the place the desktop save dialog returned. */
export async function POST(request: Request, { params }: IdRouteContext): Promise<Response> {
  try {
    assertLocalRequest(request)
    const { id } = await params

    return await runExportOne({
      request,
      schema: BodySchema,
      exportEntry: (body) => {
        return saveExportFile(id, body.path)
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
