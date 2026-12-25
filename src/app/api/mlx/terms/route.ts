import { MlxTermsBodySchema, MlxTermsQuerySchema } from '@/core/mlx/repo-terms'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { acceptTerms, readTerms } from '@/server/mlx/repo-terms'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

/** The terms of one repo, and whether this user already has access. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    const { searchParams } = new URL(request.url)
    const query = MlxTermsQuerySchema.safeParse(Object.fromEntries(searchParams))

    if (!query.success) {
      return zodError(query.error)
    }

    await secretsReadyForRead()

    return jsonResponse(await readTerms(query.data.repoId))
  } catch (error) {
    return errorResponse(error)
  }
}

/** The user agreed to the terms the window showed. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MlxTermsBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await secretsReadyForRead()

    return jsonResponse(await acceptTerms(body.data))
  } catch (error) {
    return errorResponse(error)
  }
}
