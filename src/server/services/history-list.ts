import 'server-only'

import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { localRunCount } from '@/core/active-runs'
import { ImageListQuerySchema } from '@/core/api/image'
import {
  HISTORY_MAX_PAGE_SIZE,
  HISTORY_PAGE_SIZE,
  IMAGE_MAX_ACTIVE,
  MAX_IDS,
} from '@/core/constants'
import { paginate, sortRecords } from '@/core/feed/history-filters'
import { type GenerationRecord, GENERATOR_TABS } from '@/core/schemas/generation-record'
import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { canStopLocalImage } from '@/core/submit-state'
import {
  AUDIO_FILTERS,
  HISTORY_MODES,
  type HistoryFilters,
  isGenerationActiveStatus,
  ORIGIN_FILTERS,
  STATUS_FILTERS,
} from '@/core/types'
import { isOpenEditRun } from '@/core/video-edit/edit-runs'

import { jsonError, jsonResponse, zodError } from '../http'
import { customImageProgressOf } from '../providers/custom/image-jobs'
import { generationWriteCount, listGenerations, listVisibleGenerations } from '../repos/generations'
import { listImages, listVisibleImages } from '../repos/images'
import { sortedHistory } from './history-sort-cache'
import { lightRecords } from './light-records'

const GenerationQuerySchema = z.object({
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
  attached: z.enum(['1', 'true']).optional(),
})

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

function tooManyIds(ids: readonly string[]): Response | null {
  if (ids.length <= MAX_IDS) {
    return null
  }

  return jsonError({ status: 400, error: `Too many ids (max ${MAX_IDS})` })
}

/** A remote image job reports no progress. A run on this Mac has a place in the queue, then a percent. */
function withRunProgress(record: ImageRecord): ImageRecord {
  if (!canStopLocalImage(record)) {
    return record
  }

  const progress = customImageProgressOf(record.id)

  if (isNil(progress)) {
    return record
  }

  const { percent, queueAhead } = progress

  if (isNil(queueAhead)) {
    return { ...record, runPercent: percent }
  }

  return { ...record, queueAhead }
}

interface ActiveCounts {
  activeCount: number
  localActiveCount: number
}

function activeCounts(records: readonly GenerationRecord[]): ActiveCounts {
  const active = records.filter((record) => {
    return isGenerationActiveStatus(record.status)
  })

  return { activeCount: active.length, localActiveCount: localRunCount(active) }
}

async function imageActiveResponse(counts: ActiveCounts): Promise<Response> {
  // Attached runs still need a poll target while they finish, even though
  // they never become cards.
  const all = await listImages()

  const items = sortRecords(all.filter(isImageActive))
    .slice(0, IMAGE_MAX_ACTIVE)
    .map(withRunProgress)

  return jsonResponse({ items: lightRecords(items), nextCursor: null, ...counts })
}

async function imageIdsResponse(ids: readonly string[], counts: ActiveCounts): Promise<Response> {
  // Polling looks records up by id, attached ones included, so their
  // progress can reach the source card.
  const all = await listImages()

  const found = sortRecords(
    all.filter((record) => {
      return ids.includes(record.id)
    }),
  )

  const items = lightRecords(found.map(withRunProgress))

  return jsonResponse({ items, nextCursor: null, ...counts })
}

export async function listImageHistory(request: Request): Promise<Response> {
  const query = ImageListQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  )

  if (!query.success) {
    return zodError(query.error)
  }

  const records = await listVisibleImages()
  const ids = idsOf(query.data.ids)
  const active = records.filter(isImageActive)

  const counts: ActiveCounts = {
    activeCount: active.length,
    localActiveCount: localRunCount(active),
  }

  const capError = tooManyIds(ids)

  if (!isNil(capError)) {
    return capError
  }

  if (!isNil(query.data.active)) {
    return imageActiveResponse(counts)
  }

  if (!isEmpty(ids)) {
    return imageIdsResponse(ids, counts)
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

  const page = paginate({
    records: sortRecords(filtered),
    cursor: query.data.cursor ?? null,
    limit: query.data.limit,
  })

  const items = lightRecords(page.items.map(withRunProgress))

  return jsonResponse({ ...page, items, ...counts })
}

interface GenerationHistoryParams {
  records: GenerationRecord[]
  revision: number
  query: z.infer<typeof GenerationQuerySchema>
  counts: ActiveCounts
}

async function generationPageResponse(params: GenerationHistoryParams): Promise<Response> {
  const { records, revision, query, counts } = params
  const hasFavorite = !isNil(query.favorite)
  const hasFavoriteValue = hasFavorite ? true : undefined
  let isEdited: true | undefined

  if (!isNil(query.edited)) {
    isEdited = true
  }

  const filters: HistoryFilters = {
    q: query.q,
    model: query.model,
    favorite: hasFavoriteValue,
    edited: isEdited,
    status: query.status,
    tab: query.tab,
    mode: query.mode,
    resolution: query.resolution,
    aspect: query.aspect,
    audio: query.audio,
    origin: query.origin,
  }

  const filtered = sortedHistory({ records, revision, filters })

  const page = paginate({
    records: filtered,
    cursor: query.cursor ?? null,
    limit: query.limit,
  })

  return jsonResponse({
    items: lightRecords(page.items),
    nextCursor: page.nextCursor,
    ...counts,
    isStale: page.isStale,
  })
}

/**
 * Edits still running into another video, and failed ones nobody dismissed.
 */
function attachedRunsResponse(records: GenerationRecord[]): Response {
  return jsonResponse({
    items: sortRecords(records.filter(isOpenEditRun)),
    nextCursor: null,
    ...activeCounts(records),
  })
}

export async function listGenerationHistory(request: Request): Promise<Response> {
  const query = GenerationQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  )

  if (!query.success) {
    return zodError(query.error)
  }

  const revision = generationWriteCount()
  const records = await listGenerations()
  const ids = idsOf(query.data.ids)
  const capError = tooManyIds(ids)

  if (!isNil(capError)) {
    return capError
  }

  if (!isNil(query.data.attached)) {
    return attachedRunsResponse(records)
  }

  if (!isEmpty(ids)) {
    const wanted = new Set(ids)

    return jsonResponse({
      items: lightRecords(
        sortRecords(
          records.filter((record) => {
            return wanted.has(record.id)
          }),
        ),
      ),
      nextCursor: null,
      ...activeCounts(records),
    })
  }

  return generationPageResponse({
    records: await listVisibleGenerations(),
    revision,
    query: query.data,
    counts: activeCounts(records),
  })
}
