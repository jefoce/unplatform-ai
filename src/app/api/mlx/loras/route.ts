import { MlxLoraCheckBodySchema } from '@/core/api/mlx'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { checkMlxLora } from '@/server/mlx/check-lora'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

/** Lists the LoRA files behind a Civitai or Hugging Face link. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = MlxLoraCheckBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    await secretsReadyForRead()

    return jsonResponse(await checkMlxLora(body.data))
  } catch (error) {
    return errorResponse(error)
  }
}
