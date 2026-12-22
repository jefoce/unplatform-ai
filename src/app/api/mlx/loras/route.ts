import { isNil } from 'lodash-es'

import { MlxCheckBodySchema } from '@/core/api/mlx'
import { parseRepoLink } from '@/core/mlx/repo-link'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { checkMlxLora } from '@/server/mlx/check-lora'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

/** Lists the LoRA files of one repo. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MlxCheckBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const link = parseRepoLink(body.data.link)

    if (isNil(link)) {
      throw new HttpError(400, 'Paste a Hugging Face link, like huggingface.co/owner/lora')
    }

    await secretsReadyForRead()

    return jsonResponse(await checkMlxLora(link))
  } catch (error) {
    return errorResponse(error)
  }
}
