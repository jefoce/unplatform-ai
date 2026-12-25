import { PackInstallBodySchema } from '@/core/api/pack-install'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { installPack } from '@/server/services/pack-install'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = PackInstallBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    return jsonResponse(await installPack(body.data))
  } catch (error) {
    return errorResponse(error)
  }
}
