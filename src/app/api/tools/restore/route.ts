import { RestoreRequestSchema } from '@/core/tools/restore'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { restoreAvailability, restoreRowAvailability } from '@/server/tools/restore/models'
import { runRestore } from '@/server/tools/restore/run'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = RestoreRequestSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const rows = await restoreAvailability()
    const row = restoreRowAvailability(rows, body.data.kind)

    if (!row.enabled) {
      throw new HttpError(409, row.reason ?? 'Restore is unavailable')
    }

    const result = await runRestore({ request: body.data })

    return jsonResponse(result)
  } catch (error) {
    return errorResponse(error)
  }
}
