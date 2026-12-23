import { z } from 'zod'

import { errorResponse } from '@/server/http'
import { parentJsonRoute } from '@/server/parent-guard'
import { assertLocalRequest } from '@/server/request-guard'
import { rememberNativePick } from '@/server/services/native-picks'

const BodySchema = z.object({
  paths: z.array(z.string().trim().min(1)).min(1),
})

/**
 * Desktop parent only: registers paths its dialog or drop returned.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    return await parentJsonRoute({
      request,
      schema: BodySchema,
      apply: (body) => {
        for (const target of body.paths) {
          rememberNativePick(target)
        }
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
