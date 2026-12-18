'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import { PRICING_VERSION } from '@/core/constants'
import type { RecordKind, ToolItemView } from '@/core/feed/grid-item'
import { applyFilters } from '@/core/feed/history-filters'
import { isOneOf } from '@/core/guards'
import { newToolPriceSource } from '@/core/pricing/source'
import {
  type GenerationRecord,
  GENERATOR_TABS,
  type GeneratorTab,
} from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { isRecordSource } from '@/core/schemas/tool-record'
import { toolRunLabel } from '@/core/tools/tool-catalog'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { toolEngineLine, toolModelIdOf, toolSettingChips } from '@/core/tools/tool-settings'
import { isVideoToolRole, type ToolRole } from '@/core/tools/tool-types'
import type { HistoryFilters } from '@/core/types'
import { uploadThumbUrl } from '@/lib/api/media-urls'
import { type HistoryItem, imageItems, videoItem } from '@/lib/feed/output-items'

import { runMeta } from './tool-run'
import { isToolRunEntryClaimed } from './tool-run-claims'
import { allToolRunViews, useToolRunTick } from './tool-run-status'
import type { ToolRunView } from './tool-run-types'

interface ToolPlaceholderRun {
  view: ToolRunView
  kind: ToolKind
  role: ToolRole
  inputs: ToolInputs
  uploadId: string
  tab: GeneratorTab
  body: ToolCreateBody
}

function tabOf(options: Record<string, string | number> | undefined): GeneratorTab {
  const tab = options?.tab

  if (isOneOf(GENERATOR_TABS, tab)) {
    return tab
  }

  return 'frames'
}

export interface ToolPlaceholderParams {
  recordKind: RecordKind
  loadedRecordIds: ReadonlySet<string>
  filters?: HistoryFilters
}

function toolPlaceholderRuns(): ToolPlaceholderRun[] {
  const runs: ToolPlaceholderRun[] = []

  for (const view of allToolRunViews()) {
    const meta = runMeta.get(view.id)

    if (isNil(meta)) {
      continue
    }

    const { body } = meta

    if (body.destination !== 'new-item' || isRecordSource(body.source)) {
      continue
    }

    runs.push({
      view,
      kind: meta.kind,
      role: body.role,
      inputs: body.inputs,
      uploadId: body.source.uploadId,
      tab: tabOf(body.origin?.options),
      body,
    })
  }

  return runs
}

function toolPlaceholderLabel(run: ToolPlaceholderRun): string {
  return toolRunLabel(run.role, run.inputs)
}

function toolPlaceholderView(run: ToolPlaceholderRun): ToolItemView {
  const { body } = run

  const line = toolEngineLine({
    role: run.role,
    engine: body.engine,
    inputs: body.inputs,
    modelId: body.binding?.modelId ?? toolModelIdOf(body.inputs),
    endpointId: body.binding?.endpointId ?? null,
  })

  const thumbSrc = uploadThumbUrl(run.uploadId, 640)

  return {
    label: toolPlaceholderLabel(run),
    engine: body.engine,
    engineLine: line.model,
    endpointId: line.endpoint,
    sourceThumbSrc: thumbSrc,
    sourceLabel: 'from upload',
    settings: toolSettingChips({
      role: run.role,
      engine: body.engine,
      inputs: run.inputs,
      modelId: body.binding?.modelId ?? toolModelIdOf(body.inputs),
      engineLabel: line.engine,
      fps: null,
      resultSize: null,
    }),
    createdAt: new Date().toISOString(),
  }
}

function imagePlaceholderRecord(run: ToolPlaceholderRun, label: string): ImageRecord {
  const now = new Date().toISOString()
  const estimatedUsd = run.body.engine === 'builtin' ? 0 : null

  return {
    id: run.view.id,
    createdAt: now,
    updatedAt: now,
    status: 'saving',
    provider: 'openrouter',
    preset: { id: run.kind, title: label, slug: run.kind },
    input: {
      presetId: run.kind,
      prompt: '',
      count: 1,
      aspectRatio: '1:1',
      resolution: null,
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    origin: { kind: 'tool', tool: run.kind, options: {} },
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd,
      actualUsd: null,
      priceSource: newToolPriceSource(run.body.engine, null),
      billed: null,
      pricingVersion: PRICING_VERSION,
    },
  }
}

function videoPlaceholderRecord(run: ToolPlaceholderRun, label: string): GenerationRecord {
  const now = new Date().toISOString()
  const estimatedUsd = run.body.engine === 'builtin' ? 0 : null
  const startFrame = run.tab === 'frames' ? run.uploadId : null
  const references: string[] = []

  if (run.tab === 'references') {
    references.push(run.uploadId)
  }

  return {
    id: run.view.id,
    createdAt: now,
    updatedAt: now,
    status: 'pending',
    provider: 'openrouter',
    input: {
      presetId: run.kind,
      tab: run.tab,
      prompt: '',
      audio: false,
      duration: 0,
      aspectRatio: '16:9',
      resolution: '',
      quality: null,
      frames: { start: startFrame, end: null },
      references,
      seed: null,
    },
    preset: { id: run.kind, title: label, slug: run.kind },
    inputsSnapshot: {},
    seedUsed: null,
    favorite: false,
    origin: { kind: 'tool', tool: run.kind, options: { tab: run.tab } },
    cost: {
      currency: 'USD',
      pricePerSec: 0,
      priceSource: newToolPriceSource(run.body.engine, null),
      estimatedUsd,
      actualUsd: null,
      isByok: null,
      billed: null,
      pricingVersion: PRICING_VERSION,
    },
  }
}

function toolPlaceholderItem(run: ToolPlaceholderRun): HistoryItem {
  const label = toolPlaceholderLabel(run)
  const thumbSrc = uploadThumbUrl(run.uploadId, 640)
  const tool = toolPlaceholderView(run)

  if (isVideoToolRole(run.role)) {
    return {
      ...videoItem(videoPlaceholderRecord(run, label)),
      status: 'pending',
      thumbSrc,
      canSelect: false,
      toolRunId: run.view.id,
      tool,
    }
  }

  const [item] = imageItems(imagePlaceholderRecord(run, label))

  if (isNil(item)) {
    throw new Error(`No placeholder item for tool run ${run.view.id}`)
  }

  return {
    ...item,
    status: 'saving',
    thumbSrc,
    canSelect: false,
    toolRunId: run.view.id,
    tool,
  }
}

function isPlaceholderVisible(run: ToolPlaceholderRun, params: ToolPlaceholderParams): boolean {
  const { recordKind, loadedRecordIds, filters } = params

  if (isToolRunEntryClaimed(run.view.id, loadedRecordIds) || run.view.outcome === 'no-faces') {
    return false
  }

  if (run.view.isCancelled && !run.view.isInterrupted) {
    return false
  }

  if (isVideoToolRole(run.role) !== (recordKind === 'video')) {
    return false
  }

  if (isNil(filters)) {
    return true
  }

  if (!isVideoToolRole(run.role)) {
    return imagePlaceholderMatches(filters)
  }

  const record = videoPlaceholderRecord(run, toolPlaceholderLabel(run))

  return !isEmpty(applyFilters([record], filters))
}

function imagePlaceholderMatches(filters: HistoryFilters): boolean {
  if (filters.favorite === true || !isEmpty(filters.q)) {
    return false
  }

  return isNil(filters.model) || filters.model === 'all'
}

/**
 * New-item tool runs that belong in a feed tile before their record exists.
 * A completed run leaves the list once its record loads.
 */
export function toolPlaceholderItems(params: ToolPlaceholderParams): HistoryItem[] {
  const items: HistoryItem[] = []

  for (const run of toolPlaceholderRuns()) {
    if (!isPlaceholderVisible(run, params)) {
      continue
    }

    items.push(toolPlaceholderItem(run))
  }

  return items
}

/**
 * Placeholder items that re-render as the run status changes.
 */
export function useToolPlaceholderItems(params: ToolPlaceholderParams): HistoryItem[] {
  useToolRunTick()

  return toolPlaceholderItems(params)
}
