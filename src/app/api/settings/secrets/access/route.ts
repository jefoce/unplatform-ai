import { SecretAccessBodySchema } from '@/core/secrets/keychain-access'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { resolveSecretAccess, secretStatus } from '@/server/secrets'

/**
 * Resolves the startup access or restore prompt.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = SecretAccessBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await resolveSecretAccess(body.data.action)

    return jsonResponse(secretStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
