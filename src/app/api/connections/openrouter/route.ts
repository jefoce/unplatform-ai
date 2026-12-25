import { OpenRouterConnectBodySchema, type OpenRouterConnectResponse } from '@/core/api/connections'
import {
  cancelOpenRouter,
  connectOpenRouter,
  openRouterStatus,
} from '@/server/connections/openrouter'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReady, secretsSettled } from '@/server/secrets'

export function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(openRouterStatus())
  } catch (error) {
    return errorResponse(error)
  }
}

/** Starts a sign-in. The answer is the page to open in the user's own browser. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = OpenRouterConnectBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await secretsReady()
    const answer: OpenRouterConnectResponse = { url: await connectOpenRouter(body.data) }

    return jsonResponse(answer)
  } catch (error) {
    return errorResponse(error)
  }
}

/** Ends the wait for the browser. Saved keys stay. */
export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request)
    cancelOpenRouter()
    // A key that was already being written stays, and the page reads the keys again after this.
    await secretsSettled()

    return jsonResponse(openRouterStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
