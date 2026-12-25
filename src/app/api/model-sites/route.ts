import { errorResponse, jsonResponse } from '@/server/http'
import { modelSitesStatus } from '@/server/model-sites/connect'
import { assertLocalRequest } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

/** Which model sites the user is signed in to. Never holds a token. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    await secretsReadyForRead()

    return jsonResponse(modelSitesStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
