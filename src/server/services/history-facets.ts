import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { HistoryFacetKind, HistoryFacets } from '@/core/history-facets'
import { recordSource } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'

import { toolModelPresetIds } from '../catalog/endpoint-model-cache'
import { globalState } from '../global-state'
import { getGeneration, listGenerations, onGenerationChange } from '../repos/generations'
import { getImage, listImages, onImageChange } from '../repos/images'
import type { JsonDirChange } from '../repos/json-dir-store'
import {
  addRow,
  emptyTotals,
  type FacetRow,
  facetsFromTotals,
  type FacetTotal,
  removeRow,
  replaceRow,
} from './history-facet-totals'

type FacetRecord = GenerationRecord | ImageRecord

interface FacetIndex {
  rows: Map<string, FacetRow>
  totals: FacetTotal
  facets: HistoryFacets
  isLoaded: boolean
  isDirty: boolean
  changes: JsonDirChange[]
  pending: Promise<void> | null
}

interface FacetSource {
  list: () => Promise<FacetRecord[]>
  get: (id: string) => Promise<FacetRecord | null>
  subscribe: (listener: (change: JsonDirChange) => void) => () => void
}

/**
 * An edit of another video has no card, so it never adds a filter option.
 */
async function listCardGenerations(): Promise<GenerationRecord[]> {
  const records = await listGenerations()

  return records.filter((record) => {
    return isNil(record.attachedTo)
  })
}

async function getVisibleGeneration(id: string): Promise<GenerationRecord | null> {
  const record = await getGeneration(id)

  if (isNil(record) || !isNil(record.attachedTo)) {
    return null
  }

  return record
}

const SOURCES: Record<HistoryFacetKind, FacetSource> = {
  video: { list: listCardGenerations, get: getVisibleGeneration, subscribe: onGenerationChange },
  image: { list: listImages, get: getImage, subscribe: onImageChange },
}

const indexes = globalState<Map<HistoryFacetKind, FacetIndex>>('historyFacetIndexes', () => {
  return new Map()
})

/**
 * Facets for one kind, built lazily on the first request because boot.ts is not owned here.
 * Later writes arrive through the store change listeners and the next read flushes them.
 */
export async function getHistoryFacets(kind: HistoryFacetKind): Promise<HistoryFacets> {
  const index = ensureIndex(kind)
  const toolPresetIds = await toolModelPresetIds()

  while (true) {
    schedule(index, kind)

    if (!isNil(index.pending)) {
      await index.pending

      continue
    }

    if (!index.isDirty) {
      return withoutToolModels(index.facets, toolPresetIds)
    }

    index.facets = facetsFromTotals(kind, index.totals)
    index.isDirty = false
  }
}

interface BuildHistoryFacetsParams {
  kind: HistoryFacetKind
  records: readonly FacetRecord[]
  toolPresetIds?: ReadonlySet<string>
}

/**
 * One pass over the records. Same aggregation the incremental index runs.
 */
export function buildHistoryFacets(params: BuildHistoryFacetsParams): HistoryFacets {
  const { kind, records, toolPresetIds = new Set() } = params
  const totals = emptyTotals()

  for (const record of records) {
    addRow(totals, rowOf(record))
  }

  return withoutToolModels(facetsFromTotals(kind, totals), toolPresetIds)
}

function withoutToolModels(
  facets: HistoryFacets,
  toolPresetIds: ReadonlySet<string>,
): HistoryFacets {
  if (toolPresetIds.size === 0) {
    return facets
  }

  return {
    ...facets,
    models: facets.models.filter((model) => {
      return !toolPresetIds.has(model.presetId)
    }),
  }
}

function ensureIndex(kind: HistoryFacetKind): FacetIndex {
  const existing = indexes.get(kind)

  if (!isNil(existing)) {
    return existing
  }

  const index: FacetIndex = {
    rows: new Map(),
    totals: emptyTotals(),
    facets: emptyFacets(kind),
    isLoaded: false,
    isDirty: false,
    changes: [],
    pending: null,
  }

  indexes.set(kind, index)

  SOURCES[kind].subscribe((change) => {
    index.changes.push(change)
    schedule(index, kind)
  })

  return index
}

function emptyFacets(kind: HistoryFacetKind): HistoryFacets {
  return { kind, models: [], resolutions: [], aspects: [], origins: [] }
}

function schedule(index: FacetIndex, kind: HistoryFacetKind): void {
  if (!isNil(index.pending)) {
    return
  }

  if (index.isLoaded && isEmpty(index.changes)) {
    return
  }

  index.pending = drain(index, kind).finally(() => {
    index.pending = null
  })
}

async function drain(index: FacetIndex, kind: HistoryFacetKind): Promise<void> {
  if (!index.isLoaded) {
    await loadAll(index, kind)
  }

  await drainChanges(index, kind)
}

async function drainChanges(index: FacetIndex, kind: HistoryFacetKind): Promise<void> {
  while (!isEmpty(index.changes)) {
    const changes = index.changes.splice(0)

    for (const change of changes) {
      if (change.kind === 'forget') {
        removeRow({ totals: index.totals, rows: index.rows, id: change.id })

        continue
      }

      const record = await SOURCES[kind].get(change.id)

      if (isNil(record)) {
        removeRow({ totals: index.totals, rows: index.rows, id: change.id })

        continue
      }

      replaceRow({ totals: index.totals, rows: index.rows, row: rowOf(record) })
    }

    index.isDirty = true
  }
}

/**
 * The only full read. Later writes reach the index through the change queue.
 */
async function loadAll(index: FacetIndex, kind: HistoryFacetKind): Promise<void> {
  const records = await SOURCES[kind].list()

  index.rows = new Map()
  index.totals = emptyTotals()

  for (const record of records) {
    const row = rowOf(record)

    index.rows.set(row.id, row)
    addRow(index.totals, row)
  }

  index.facets = facetsFromTotals(kind, index.totals)
  index.isLoaded = true
  index.isDirty = false
}

function rowOf(record: FacetRecord): FacetRow {
  const source = recordSource(record)

  return {
    id: record.id,
    presetId: record.input.presetId,
    title: source.presetTitle,
    badge: source.badge,
    lastAt: record.createdAt,
    resolution: record.input.resolution,
    aspect: record.input.aspectRatio,
    isTool: record.origin?.kind === 'tool',
  }
}
