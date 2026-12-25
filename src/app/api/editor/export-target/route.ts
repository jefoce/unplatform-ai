import { ExportTargetBodySchema } from '@/core/editor/api'
import { chooseExportTarget } from '@/server/editor/export-target'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/** Asks for the place of an export. The desktop app has its own dialog and does not come here. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertLocalRequest(request)
    const body = ExportTargetBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse({ path: await chooseExportTarget(body.data) })
  } catch (error) {
    return errorResponse(error)
  }
}
