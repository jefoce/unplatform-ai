import { z } from 'zod'

import { isNonEmptyString } from '@/core/guards'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { addFolder } from '@/server/repos/folders'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { rememberNativePick } from '@/server/services/native-picks'
import { getSystem } from '@/server/system'

const BodySchema = z.object({})

const PROMPT = 'Choose a folder'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = BodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const path = await getSystem().chooseFolder({ prompt: PROMPT })

    if (!isNonEmptyString(path)) {
      return jsonResponse(null, { status: 201 })
    }

    rememberNativePick(path)

    return jsonResponse(await addFolder({ path }), { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
