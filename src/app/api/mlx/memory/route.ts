import { isNil } from 'lodash-es'

import { MlxMemoryBodySchema } from '@/core/api/mlx'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { acceptMlxMemory, checkMlxMemory } from '@/server/mlx/memory-check'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

/** What one run would take now. With `accepted` the user has read the warning. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MlxMemoryBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const { accepted } = body.data

    if (!isNil(accepted)) {
      await acceptMlxMemory(body.data, accepted)
    }

    return jsonResponse(await checkMlxMemory(body.data))
  } catch (error) {
    return errorResponse(error)
  }
}
