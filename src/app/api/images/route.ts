import { isEmpty, isNil } from 'lodash-es'

import { ImageSubmitSchema } from '@/core/api/image'
import { IMAGE_MAX_ACTIVE } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import { primaryBinding } from '@/core/presets/common/bindings'
import { isImageActive } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageDraft } from '@/core/validation/image'
import { validateMaskInput } from '@/core/validation/mask'
import { findImagePresetAny } from '@/server/catalog/model-catalog'
import { isMockMode } from '@/server/config/mock-mode'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { listImages } from '@/server/repos/images'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { getSecret, secretsReady } from '@/server/secrets'
import { loadCatalogEntry } from '@/server/services/estimate-generation'
import { listImageHistory } from '@/server/services/history-list'
import { idempotencyKeyOf, withIdempotency } from '@/server/services/idempotency'
import { createImage } from '@/server/services/image-create'
import { priceImage } from '@/server/services/image-price'
import { withLock } from '@/server/sync/lock'
import { loadUploadsByIds } from '@/server/uploads/uploads'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return await listImageHistory(request)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = ImageSubmitSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const preset = await findImagePresetAny(body.data.presetId)

    if (!preset) {
      return jsonError({ status: 400, error: 'Unknown model' })
    }

    const uploads = await loadUploadsByIds(body.data.references)
    const problems = validateImageDraft({ preset, input: body.data, uploads })

    if (!isEmpty(problems)) {
      const messages = problems.map(issueText)

      return jsonError({ status: 400, error: messages[0] ?? 'Invalid input', details: messages })
    }

    const maskProblem = validateMaskInput({ preset, input: body.data })

    if (!isNil(maskProblem)) {
      return jsonError({ status: 400, error: maskProblem })
    }

    await secretsReady()

    const binding = primaryBinding(preset)

    if (
      binding.provider !== 'custom' &&
      !isMockMode() &&
      !isNonEmptyString(getSecret('OPENROUTER_API_KEY'))
    ) {
      return jsonError({ status: 400, error: 'OpenRouter key is not set' })
    }

    await loadCatalogEntry(preset.id)

    const created = await withIdempotency({
      key: idempotencyKeyOf(request),
      run: async () => {
        const price = await priceImage({ preset, input: body.data })

        return withLock('active-images', async () => {
          const activeCount = (await listImages()).filter(isImageActive).length

          if (activeCount >= IMAGE_MAX_ACTIVE) {
            throw new HttpError(
              429,
              `${IMAGE_MAX_ACTIVE} images already generating. Wait for one to finish.`,
            )
          }

          return createImage({ preset, input: body.data, price })
        })
      },
    })

    return jsonResponse(created, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
