import { isNil } from 'lodash-es'
import { Activity, Brush, Eraser, Focus, ImageUp, Scissors, WandSparkles } from 'lucide-react'
import type { ReactNode } from 'react'

import type { CatalogEntry, ModelStatus } from '@/core/catalog'
import type { PickerModel } from '@/core/feed/picker-model'
import { isOneOf } from '@/core/guards'
import { findPreset, minDuration } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import { resolutionRange } from '@/core/presets/common/display'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import { formatUsd } from '@/core/pricing/format'
import { showPrice } from '@/core/pricing/visibility'
import type { ProviderKindId } from '@/core/providers/types'
import { TOOL_CATALOG, type ToolCatalogEntry, toolKindsForMedia } from '@/core/tools/tool-catalog'
import { TOOL_KINDS, type ToolKind } from '@/core/tools/tool-kind'

export type PickerKind = 'video' | 'image'

const TOOL_ROW_PREFIX = 'tool:'

export interface PickerRow extends PickerModel {
  kind?: ProviderKindId
  badge?: string | null
  status?: ModelStatus
  reason?: string | null
  isCustom?: boolean
  resolutionText: string | null
  durationText: string | null
  hasAudio: boolean
  mediaKind: PickerKind
  toolKind?: ToolKind
  toolIcon?: ReactNode
}

type PickerGroupKind = ProviderKindId | 'tools'

export interface PickerGroup {
  kind: PickerGroupKind
  title: string
  rows: PickerRow[]
}

const GROUP_TITLES: Record<ProviderKindId, string> = {
  openrouter: 'OpenRouter',
  custom: 'ComfyUI',
}

/**
 * Tool kind behind a picker row id, or null for a plain model row.
 */
export function toolKindOfId(id: string): ToolKind | null {
  if (!id.startsWith(TOOL_ROW_PREFIX)) {
    return null
  }

  const raw = id.slice(TOOL_ROW_PREFIX.length)

  if (!isOneOf(TOOL_KINDS, raw)) {
    return null
  }

  return raw
}

const TOOL_ICONS = {
  upscale: <ImageUp size={18} aria-hidden />,
  remove_background: <Scissors size={18} aria-hidden />,
  clean_up: <Eraser size={18} aria-hidden />,
  restore: <WandSparkles size={18} aria-hidden />,
  blur_background: <Focus size={18} aria-hidden />,
  smooth_motion: <Activity size={18} aria-hidden />,
  mask: <Brush size={18} aria-hidden />,
} satisfies Record<ToolKind, ReactNode>

export function toolRow(tool: ToolKind, kind: PickerKind): PickerRow {
  const entry: ToolCatalogEntry = TOOL_CATALOG[tool]

  return {
    id: `${TOOL_ROW_PREFIX}${tool}`,
    title: entry.label,
    icon: 'sparkles',
    description: entry.description,
    priceText: '',
    badge: null,
    status: 'available',
    reason: null,
    isCustom: false,
    resolutionText: null,
    durationText: null,
    hasAudio: false,
    mediaKind: kind,
    toolKind: tool,
    toolIcon: TOOL_ICONS[tool],
  }
}

/**
 * Tools for one media, in catalog order, without Mask.
 */
export function toolRows(kind: PickerKind): PickerRow[] {
  return toolKindsForMedia(kind)
    .filter((tool) => {
      return tool !== 'mask'
    })
    .map((tool) => {
      return toolRow(tool, kind)
    })
}

function staticRow(model: PickerModel, kind: PickerKind): PickerRow {
  return {
    ...model,
    kind: 'openrouter',
    badge: null,
    status: 'available',
    reason: null,
    isCustom: false,
    resolutionText: null,
    durationText: null,
    hasAudio: false,
    mediaKind: kind,
  }
}

function isVideoPreset(preset: VideoPreset | ImagePreset): preset is VideoPreset {
  return 'duration' in preset
}

function customPrice(entry: CatalogEntry, preset: VideoPreset | ImagePreset): string {
  const usd = entry.pricing?.skus.per_run ?? primaryBinding(preset).pricing.fallback.per_run ?? 0

  if (!showPrice({ local: true }, usd)) {
    return ''
  }

  const unit = entry.source.priceUnit === 'second' ? 's' : 'run'

  return `${formatUsd(usd)} / ${unit}`
}

/** Preset description for both kinds, empty when the preset has none. */
function descriptionOf(preset: VideoPreset | ImagePreset): string {
  return preset.description ?? ''
}

export interface VideoBadgeText {
  resolutionText: string | null
  durationText: string | null
}

/**
 * Video badge text shared by built-in and custom rows.
 * Uses a plain hyphen and no space before s.
 */
export function videoBadgeText(preset: VideoPreset, aspect: string): VideoBadgeText {
  const range = resolutionRange(preset, { aspect })
  let resolutionText: string | null = null
  let durationText: string | null = null

  if (!isNil(range)) {
    resolutionText = range.replaceAll('\u2013', '-')
  }

  if (preset.duration.max > 0) {
    durationText = `${minDuration(preset)}-${preset.duration.max}s`
  }

  return { resolutionText, durationText }
}

interface CustomRowParams {
  entry: CatalogEntry
  preset: VideoPreset | ImagePreset
  aspect: string | undefined
}

function customRow(params: CustomRowParams): PickerRow {
  const { entry, preset, aspect } = params
  const isVideo = isVideoPreset(preset)
  let resolutionText: string | null = null
  let durationText: string | null = null
  let hasAudio = false
  let mediaKind: PickerKind = 'image'

  if (isVideo) {
    const badges = videoBadgeText(preset, aspect ?? preset.defaultAspectRatio)

    resolutionText = badges.resolutionText
    durationText = badges.durationText
    hasAudio = preset.audio.supported
    mediaKind = 'video'
  }

  return {
    id: preset.id,
    title: preset.title,
    icon: preset.icon,
    description: descriptionOf(preset),
    priceText: customPrice(entry, preset),
    kind: 'custom',
    badge: entry.source.badge,
    status: entry.status,
    reason: entry.reason,
    isCustom: true,
    resolutionText,
    durationText,
    hasAudio,
    mediaKind,
  }
}

function badgeOrder(row: PickerRow): string {
  return row.badge ?? ''
}

function byBadgeThenTitle(a: PickerRow, b: PickerRow): number {
  const badgeOrdered = badgeOrder(a).localeCompare(badgeOrder(b))

  if (badgeOrdered !== 0) {
    return badgeOrdered
  }

  return a.title.localeCompare(b.title)
}

interface CustomRowsParams {
  entries: readonly CatalogEntry[]
  kind: PickerKind
  aspect: string | undefined
}

/** Custom entries for one tab. Missing models are hidden but stay in the trigger. */
function customRows(params: CustomRowsParams): PickerRow[] {
  const { entries, kind, aspect } = params

  const rows: PickerRow[] = []

  for (const entry of entries) {
    const preset = entry.preset

    if (isNil(preset) || entry.source.kind !== 'custom') {
      continue
    }

    if (isVideoPreset(preset) !== (kind === 'video')) {
      continue
    }

    if (entry.status === 'missing') {
      continue
    }

    rows.push(customRow({ entry, preset, aspect }))
  }

  return rows.sort(byBadgeThenTitle)
}

interface PickerGroupsParams {
  models: readonly PickerModel[]
  entries: readonly CatalogEntry[]
  kind: PickerKind
  aspect?: string
  hasTools?: boolean
}

/**
 * Tools lead the list when the caller can select one, then OpenRouter,
 * then ComfyUI rows sorted by badge and title.
 */
export function pickerGroups(params: PickerGroupsParams): PickerGroup[] {
  const { models, entries, kind, aspect, hasTools } = params

  const openrouter = models.map((model) => {
    return staticRow(model, kind)
  })

  const custom = customRows({ entries, kind, aspect })

  const groups: PickerGroup[] = []

  if (hasTools === true) {
    groups.push({ kind: 'tools', title: 'Tools', rows: toolRows(kind) })
  }

  groups.push({ kind: 'openrouter', title: GROUP_TITLES.openrouter, rows: openrouter })

  if (custom.length > 0) {
    groups.push({ kind: 'custom', title: GROUP_TITLES.custom, rows: custom })
  }

  return groups
}

/** Static or runtime title for a preset id, or null when the preset is unknown. */
export function selectedTitle(selectedId: string): string | null {
  const preset = findPreset(selectedId) ?? findImagePreset(selectedId)

  return preset?.title ?? null
}
