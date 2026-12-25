'use client'

import { isEmpty, isNil } from 'lodash-es'

import { PRICING_VERSION } from '@/core/constants'
import type { RecordKind, ToolItemView } from '@/core/feed/grid-item'
import { applyFilters } from '@/core/feed/history-filters'
import { newToolPriceSource } from '@/core/pricing/source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { toolRunLabel } from '@/core/tools/tool-catalog'
import { toolEngineLine, toolModelIdOf, toolSettingChips } from '@/core/tools/tool-settings'
import type { HistoryFilters } from '@/core/types'
import { type HistoryItem } from '@/lib/feed/history-item'
import { imageItems } from '@/lib/feed/image-items'
import { videoItem } from '@/lib/feed/video-item'

import { type ToolPlaceholderRun, toolPlaceholderRuns } from './tool-placeholder-runs'
import { isToolRunEntryClaimed } from './tool-run-claims'

export interface ToolPlaceholderParams {
  recordKind: RecordKind
  loadedRecordIds: ReadonlySet<string>
  filters?: HistoryFilters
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

  return {
    label: toolPlaceholderLabel(run),
    engine: body.engine,
    engineLine: line.model,
    endpointId: line.endpoint,
    sourceThumbSrc: run.sourceThumbSrc,
    sourceLabel: run.sourceLabel,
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

  if (run.tab === 'references' && !isNil(run.uploadId)) {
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
  const thumbSrc = run.sourceThumbSrc
  const tool = toolPlaceholderView(run)

  if (run.recordKind === 'video') {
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

  if (run.recordKind !== recordKind) {
    return false
  }

  if (isNil(filters)) {
    return true
  }

  if (run.recordKind === 'image') {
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
