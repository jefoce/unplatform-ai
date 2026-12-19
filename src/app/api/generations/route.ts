import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { HISTORY_MAX_PAGE_SIZE, HISTORY_PAGE_SIZE, MAX_IDS } from '@/core/constants'
import { countActive, paginate, sortRecords } from '@/core/feed/history-filters'
import { GENERATOR_TABS } from '@/core/schemas/generation-record'
import {
  AUDIO_FILTERS,
  HISTORY_MODES,
  type HistoryFilters,
  ORIGIN_FILTERS,
  STATUS_FILTERS,
} from '@/core/types'
import { buildInputSchema } from '@/core/validation/video'
import { findVideoPresetAny } from '@/server/catalog/model-catalog'
import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { generationWriteCount, listGenerations } from '@/server/repos/generations'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { secretsReady } from '@/server/secrets'
import { createGeneration } from '@/server/services/create-generation'
import { sortedHistory } from '@/server/services/history-sort-cache'
import { idempotencyKeyOf, withIdempotency } from '@/server/services/idempotency'

export const dynamic = 'force-dynamic'

const QuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(HISTORY_MAX_PAGE_SIZE).catch(HISTORY_PAGE_SIZE),
  favorite: z.enum(['1', 'true']).optional(),
  edited: z.enum(['1', 'true']).optional(),
  status: z.enum(STATUS_FILTERS).catch('all'),
  tab: z.enum([...GENERATOR_TABS, 'all']).catch('all'),
  mode: z.enum(HISTORY_MODES).catch('all'),
  resolution: z.string().optional(),
  aspect: z.string().optional(),
  audio: z.enum(AUDIO_FILTERS).catch('any'),
  origin: z.enum(ORIGIN_FILTERS).catch('all'),
  q: z.string().optional(),
  model: z.string().optional(),
  ids: z.string().optional(),
})

const PresetIdSchema = z.object({ presetId: z.string() }).loose()

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    const body = Object.fromEntries(new URL(request.url).searchParams)
    const query = QuerySchema.safeParse(body)

    if (!query.success) {
      return zodError(query.error)
    }

    const revision = generationWriteCount()
    const records = await listGenerations()

    const ids = (query.data.ids ?? '')
      .split(',')
      .map((part) => {
        return part.trim()
      })
      .filter(Boolean)

    if (ids.length > MAX_IDS) {
      return jsonError({ status: 400, error: `Too many ids (max ${MAX_IDS})` })
    }

    if (!isEmpty(ids)) {
      const wanted = new Set(ids)

      return jsonResponse({
        items: sortRecords(
          records.filter((record) => {
            return wanted.has(record.id)
          }),
        ),
        nextCursor: null,
        activeCount: countActive(records),
      })
    }

    const hasFavorite = !isNil(query.data.favorite)
    const hasFavoriteValue = hasFavorite ? true : undefined
    let isEdited: true | undefined

    if (!isNil(query.data.edited)) {
      isEdited = true
    }

    const filters: HistoryFilters = {
      q: query.data.q,
      model: query.data.model,
      favorite: hasFavoriteValue,
      edited: isEdited,
      status: query.data.status,
      tab: query.data.tab,
      mode: query.data.mode,
      resolution: query.data.resolution,
      aspect: query.data.aspect,
      audio: query.data.audio,
      origin: query.data.origin,
    }

    const filtered = sortedHistory({
      records,
      revision,
      filters,
    })

    const page = paginate({
      records: filtered,
      cursor: query.data.cursor ?? null,
      limit: query.data.limit,
    })

    return jsonResponse({
      items: page.items,
      nextCursor: page.nextCursor,
      activeCount: countActive(records),
      isStale: page.isStale,
    })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = await readJsonBody(request)
    const presetId = PresetIdSchema.safeParse(body)

    if (!presetId.success) {
      return zodError(presetId.error)
    }

    const preset = await findVideoPresetAny(presetId.data.presetId)

    if (!preset) {
      return jsonError({ status: 400, error: 'Unknown model' })
    }

    const input = buildInputSchema(preset).safeParse(body)

    if (!input.success) {
      return zodError(input.error)
    }

    await secretsReady()

    const created = await withIdempotency({
      key: idempotencyKeyOf(request),
      run: () => {
        return createGeneration(input.data)
      },
    })

    return jsonResponse(created, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
