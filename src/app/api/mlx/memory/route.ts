import { MlxMemoryBodySchema } from '@/core/api/mlx'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { acceptMlxSwap, checkMlxMemory } from '@/server/mlx/memory-check'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

/** What one run would take now. With `isAccepted` the user has read the swap warning. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MlxMemoryBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    if (body.data.isAccepted) {
      await acceptMlxSwap(body.data)
    }

    return jsonResponse(await checkMlxMemory(body.data))
  } catch (error) {
    return errorResponse(error)
  }
}
