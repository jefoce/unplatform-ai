import { isNil } from 'lodash-es'

import { MlxCheckBodySchema } from '@/core/api/mlx'
import { parseRepoLink } from '@/core/mlx/repo-link'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { checkMlxLink } from '@/server/mlx/check-link'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MlxCheckBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const link = parseRepoLink(body.data.link)

    if (isNil(link)) {
      throw new HttpError(400, 'Paste a Hugging Face model link, like huggingface.co/owner/model')
    }

    await secretsReadyForRead()

    return jsonResponse(await checkMlxLink(link))
  } catch (error) {
    return errorResponse(error)
  }
}
