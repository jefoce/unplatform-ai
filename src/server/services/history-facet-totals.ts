import 'server-only'

import { isNil } from 'lodash-es'

import {
  HISTORY_ORIGINS,
  type HistoryFacetKind,
  type HistoryFacets,
  type HistoryOrigin,
  type ModelFacet,
} from '@/core/history-facets'
import { IMAGE_ASPECT_RATIOS, IMAGE_RESOLUTIONS } from '@/core/presets/image/types'
import { ASPECT_RATIOS, RESOLUTIONS } from '@/core/presets/video/types'

export interface FacetRow {
  id: string
  presetId: string
  title: string
  badge: string | null
  lastAt: string
  resolution: string | null
  aspect: string
  isTool: boolean
}

interface ModelGroup {
  presetId: string
  title: string
  badge: string | null
  count: number
  lastAt: string
  newestId: string
}

export interface FacetTotal {
  groups: Map<string, ModelGroup>
  resolutions: Map<string, number>
  aspects: Map<string, number>
  origins: Map<string, number>
}

interface FacetOrder {
  resolutions: readonly string[]
  aspects: readonly string[]
}

interface RemoveRowParams {
  totals: FacetTotal
  rows: Map<string, FacetRow>
  id: string
}

export interface ReplaceRowParams {
  totals: FacetTotal
  rows: Map<string, FacetRow>
  row: FacetRow
}

const FACET_ORDER: Record<HistoryFacetKind, FacetOrder> = {
  video: { resolutions: RESOLUTIONS, aspects: [...ASPECT_RATIOS, 'auto'] },
  image: { resolutions: IMAGE_RESOLUTIONS, aspects: [...IMAGE_ASPECT_RATIOS, 'auto'] },
}

export function emptyTotals(): FacetTotal {
  return {
    groups: new Map(),
    resolutions: new Map(),
    aspects: new Map(),
    origins: new Map(),
  }
}

export function addRow(totals: FacetTotal, row: FacetRow): void {
  const group = totals.groups.get(row.presetId)

  if (isNil(group)) {
    totals.groups.set(row.presetId, {
      presetId: row.presetId,
      title: row.title,
      badge: row.badge,
      count: 1,
      lastAt: row.lastAt,
      newestId: row.id,
    })
  } else {
    group.count += 1

    if (isNewest(row, group)) {
      group.title = row.title
      group.badge = row.badge
      group.lastAt = row.lastAt
      group.newestId = row.id
    }
  }

  if (!isNil(row.resolution)) {
    increment(totals.resolutions, row.resolution)
  }

  increment(totals.aspects, row.aspect)

  if (row.isTool) {
    increment(totals.origins, 'tools')
  }
}

/**
 * Takes one row out of the live totals before its replacement is added.
 */
export function removeRow(params: RemoveRowParams): void {
  const { totals, rows, id } = params
  const row = rows.get(id)

  if (isNil(row)) {
    return
  }

  rows.delete(id)

  const group = totals.groups.get(row.presetId)

  if (isNil(group)) {
    return
  }

  group.count -= 1

  if (group.count === 0) {
    totals.groups.delete(row.presetId)
  } else if (group.newestId === row.id) {
    applyNewest(group, nextNewest(rows, row.presetId))
  }

  decrement(totals.resolutions, row.resolution)
  decrement(totals.aspects, row.aspect)

  if (row.isTool) {
    decrement(totals.origins, 'tools')
  }
}

/**
 * Replaces one row without rescanning the group. A status write keeps the facet
 * dimensions and the created date, so the group fields stay valid.
 */
export function replaceRow(params: ReplaceRowParams): void {
  const { totals, rows, row } = params
  const previous = rows.get(row.id)

  if (isNil(previous)) {
    rows.set(row.id, row)
    addRow(totals, row)

    return
  }

  const isSameGroup =
    previous.presetId === row.presetId &&
    previous.resolution === row.resolution &&
    previous.aspect === row.aspect

  if (!isSameGroup || previous.lastAt !== row.lastAt) {
    removeRow({ totals, rows, id: row.id })
    rows.set(row.id, row)
    addRow(totals, row)

    return
  }

  rows.set(row.id, row)

  const group = totals.groups.get(row.presetId)

  if (!isNil(group) && group.newestId === row.id) {
    group.title = row.title
    group.badge = row.badge
  }
}

export function facetsFromTotals(kind: HistoryFacetKind, totals: FacetTotal): HistoryFacets {
  const origins: HistoryOrigin[] = HISTORY_ORIGINS.filter((origin) => {
    return totals.origins.has(origin)
  })

  return {
    kind,
    models: [...totals.groups.values()].map(toModelFacet).sort(compareModels),
    resolutions: orderPresent(new Set(totals.resolutions.keys()), FACET_ORDER[kind].resolutions),
    aspects: orderPresent(new Set(totals.aspects.keys()), FACET_ORDER[kind].aspects),
    origins,
  }
}

function nextNewest(rows: Map<string, FacetRow>, presetId: string): FacetRow | null {
  let newest: FacetRow | null = null

  for (const candidate of rows.values()) {
    if (candidate.presetId !== presetId) {
      continue
    }

    if (isNil(newest) || isNewer(candidate, newest)) {
      newest = candidate
    }
  }

  return newest
}

function applyNewest(group: ModelGroup, newest: FacetRow | null): void {
  if (isNil(newest)) {
    return
  }

  group.title = newest.title
  group.badge = newest.badge
  group.lastAt = newest.lastAt
  group.newestId = newest.id
}

function increment(counts: Map<string, number>, value: string): void {
  counts.set(value, (counts.get(value) ?? 0) + 1)
}

function decrement(counts: Map<string, number>, value: string | null): void {
  if (isNil(value)) {
    return
  }

  const next = (counts.get(value) ?? 0) - 1

  if (next <= 0) {
    counts.delete(value)

    return
  }

  counts.set(value, next)
}

function isNewer(row: FacetRow, other: FacetRow): boolean {
  if (row.lastAt > other.lastAt) {
    return true
  }

  if (row.lastAt < other.lastAt) {
    return false
  }

  return row.id < other.id
}

function isNewest(row: FacetRow, group: ModelGroup): boolean {
  if (row.lastAt > group.lastAt) {
    return true
  }

  if (row.lastAt < group.lastAt) {
    return false
  }

  return row.id < group.newestId
}

function toModelFacet(group: ModelGroup): ModelFacet {
  const { presetId, title, badge, count, lastAt } = group

  return { presetId, title, badge, count, lastAt }
}

/**
 * Newest model first, then by preset id so equal timestamps stay stable.
 */
function compareModels(left: ModelFacet, right: ModelFacet): number {
  if (left.lastAt === right.lastAt) {
    return left.presetId.localeCompare(right.presetId)
  }

  if (left.lastAt < right.lastAt) {
    return 1
  }

  return -1
}

function orderPresent(present: Set<string>, order: readonly string[]): string[] {
  const known = order.filter((value) => {
    return present.has(value)
  })

  const extras = [...present]
    .filter((value) => {
      return !order.includes(value)
    })
    .sort()

  return [...known, ...extras]
}
