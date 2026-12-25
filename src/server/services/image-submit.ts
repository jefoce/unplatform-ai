import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { activeLimitFor } from '@/core/active-runs'
import { ImageSubmitSchema } from '@/core/api/image'
import { IMAGE_MAX_ACTIVE } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import { primaryBinding } from '@/core/presets/common/bindings'
import { isImageActive } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageDraft } from '@/core/validation/image'
import { validateMaskInput } from '@/core/validation/mask'

import { findImagePresetAny } from '../catalog/model-catalog'
import { isMockMode } from '../config/mock-mode'
import { HttpError } from '../errors'
import { jsonError, jsonResponse, zodError } from '../http'
import { listImages } from '../repos/images'
import { readJsonBody } from '../request-guard'
import { getSecret, secretsReady } from '../secrets'
import { withLock } from '../sync/lock'
import { loadUploadsByIds } from '../uploads/uploads'
import { loadCatalogEntry } from './estimate-generation'
import { idempotencyKeyOf, withIdempotency } from './idempotency'
import { createImage } from './image-create'
import { priceImage } from './image-price'

export async function submitImage(request: Request): Promise<Response> {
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
        const { count, max } = activeLimitFor({
          presetId: body.data.presetId,
          active: (await listImages()).filter(isImageActive),
          cloudMax: IMAGE_MAX_ACTIVE,
        })

        if (count >= max) {
          throw new HttpError(429, `${max} images already generating. Wait for one to finish.`)
        }

        return createImage({ preset, input: body.data, price })
      })
    },
  })

  return jsonResponse(created, { status: 201 })
}
