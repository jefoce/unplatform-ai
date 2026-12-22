import { SecretStorageBodySchema } from '@/core/secrets/keychain-access'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretStatus, switchSecretStorage } from '@/server/secrets'

/**
 * Moves saved keys to the chosen storage and returns fresh status.
 */
export async function PUT(request: Request) {
  try {
    assertLocalRequest(request)
    const body = SecretStorageBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await switchSecretStorage(body.data.storage, { isEmpty: body.data.empty === true })

    return jsonResponse(secretStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
