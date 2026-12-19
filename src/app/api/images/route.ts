import { isEmpty, isNil } from 'lodash-es'

import { ImageListQuerySchema, ImageSubmitSchema } from '@/core/api/image'
import { IMAGE_MAX_ACTIVE, MAX_IDS } from '@/core/constants'
import { paginate, sortRecords } from '@/core/feed/history-filters'
import { isNonEmptyString } from '@/core/guards'
import { primaryBinding } from '@/core/presets/common/bindings'
import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageDraft } from '@/core/validation/image'
import { validateMaskInput } from '@/core/validation/mask'
import { findImagePresetAny } from '@/server/catalog/model-catalog'
import { isMockMode } from '@/server/config/mock-mode'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { listImages, listVisibleImages } from '@/server/repos/images'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { getSecret, secretsReady } from '@/server/secrets'
import { loadCatalogEntry } from '@/server/services/estimate-generation'
import { idempotencyKeyOf, withIdempotency } from '@/server/services/idempotency'
import { createImage } from '@/server/services/image-create'
import { priceImage } from '@/server/services/image-price'
import { withLock } from '@/server/sync/lock'
import { loadUploadsByIds } from '@/server/uploads/uploads'

export const dynamic = 'force-dynamic'

function isFavorite(record: ImageRecord): boolean {
  return record.outputs.some((output) => {
    return output.status === 'saved' && output.favorite
  })
}

function matchesQuery(record: ImageRecord, query: string): boolean {
  const text = query.trim().toLowerCase()

  if (text === '') {
    return true
  }

  return `${record.input.prompt} ${record.preset.title}`.toLowerCase().includes(text)
}

function idsOf(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((part) => {
      return part.trim()
    })
    .filter(Boolean)
}

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    const body = Object.fromEntries(new URL(request.url).searchParams)
    const query = ImageListQuerySchema.safeParse(body)

    if (!query.success) {
      return zodError(query.error)
    }

    const records = await listVisibleImages()
    const ids = idsOf(query.data.ids)
    const activeCount = records.filter(isImageActive).length

    if (ids.length > MAX_IDS) {
      return jsonError({ status: 400, error: `Too many ids (max ${MAX_IDS})` })
    }

    if (!isNil(query.data.active)) {
      // Attached runs still need a poll target while they finish, even though
      // they never become cards.
      const all = await listImages()
      const items = sortRecords(all.filter(isImageActive)).slice(0, IMAGE_MAX_ACTIVE)

      return jsonResponse({ items, nextCursor: null, activeCount })
    }

    if (!isEmpty(ids)) {
      // Polling looks records up by id, attached ones included, so their
      // progress can reach the source card.
      const all = await listImages()

      const found = sortRecords(
        all.filter((record) => {
          return ids.includes(record.id)
        }),
      )

      return jsonResponse({ items: found, nextCursor: null, activeCount })
    }

    const filtered = records.filter((record) => {
      if (!isNil(query.data.favorite) && !isFavorite(record)) {
        return false
      }

      if (!isNil(query.data.presetId) && record.input.presetId !== query.data.presetId) {
        return false
      }

      return matchesQuery(record, query.data.q ?? '')
    })

    const selected = sortRecords(filtered)

    const page = paginate({
      records: selected,
      cursor: query.data.cursor ?? null,
      limit: query.data.limit,
    })

    return jsonResponse({ ...page, activeCount })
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
