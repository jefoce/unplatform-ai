/* eslint-disable max-lines -- output adapters share one item shape */
import { isEmpty, isNil } from 'lodash-es'

import { IMAGE_COUNT_MAX, POSTER_WIDTHS, PREVIEW_WIDTH, THUMB_WIDTH } from '@/core/constants'
import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { GridItem, GridItemStatus, ToolItemView } from '@/core/feed/grid-item'
import { videoRecordAspect } from '@/core/media/aspect'
import { aspectSize, parseAspect, type PixelSize } from '@/core/media/geometry'
import type { MediaKindCounts } from '@/core/media/media-types'
import { canonicalizePrompt, referenceSlots, type RefSlot } from '@/core/prompt-tokens'
import { isRawId } from '@/core/record-source'
import type { GenerationRecord, RecordOutput } from '@/core/schemas/generation-record'
import {
  type ImageOutput,
  type ImageOutputStatus,
  type ImageRecord,
  type ImageRecordStatus,
  type ImageSavedOutput,
  isAttachedImage,
  isImageActive,
  isImageActiveStatus,
} from '@/core/schemas/image-record'
import type { ToolItemMeta } from '@/core/schemas/tool-item-meta'
import type { ToolRecordSource } from '@/core/schemas/tool-record'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { toolEngineLine, toolSettingChips } from '@/core/tools/tool-settings'
import { TERMINAL_STATUSES } from '@/core/types'
import { mediaUrl, thumbUrl, uploadThumbUrl } from '@/lib/api/media-urls'

export interface VideoGridItem extends GridItem {
  recordKind: 'video'
  source: GenerationRecord
}

export interface ImageGridItem extends GridItem {
  recordKind: 'image'
  source: ImageRecord
  output: ImageOutput | null
  costUsd: number | null
}

/** One view item plus the record it came from, so actions keep their data. */
export type HistoryItem = VideoGridItem | ImageGridItem

/** Accessible checkbox name: model plus the first 40 prompt characters. */
export function selectionLabel(item: HistoryItem): string {
  return `Select ${item.modelTitle} ${item.prompt.slice(0, 40)}`.trim()
}

/** Only terminal records can be selected, active work cannot be acted on. */
function isSelectable(record: GenerationRecord): boolean {
  return TERMINAL_STATUSES.includes(record.status)
}

const isTerminalImageRecord = (status: ImageRecordStatus): boolean => {
  return !isImageActiveStatus(status)
}

/** Saved and failed outputs are selectable, pending ones stay locked. */
const isSelectableOutput = (status: ImageOutputStatus): boolean => {
  return status !== 'pending'
}

export function isVideoItem(item: HistoryItem): item is VideoGridItem {
  return item.recordKind === 'video'
}

export function isImageItem(item: HistoryItem): item is ImageGridItem {
  return item.recordKind === 'image'
}

interface ThumbSrcParams {
  ref: string
  version: string
  width?: number
}

/**
 * Thumbnail URL for a ref, matching the API route.
 * The version keeps the immutable browser cache keyed to the source record.
 */
function thumbSrc(params: ThumbSrcParams): string {
  const { ref, version, width = THUMB_WIDTH } = params

  return thumbUrl({ ref, w: width, v: version })
}

const imageMediaSrc = (ref: string): string => {
  return mediaUrl(ref)
}

/**
 * Cover ref of the version stack, null when the card has no edits.
 */
function recordCover(record: GenerationRecord | ImageRecord): string | null {
  if (isNil(record.edits)) {
    return null
  }

  return editCoverRef({ recordId: record.id, versionId: record.edits.coverId })
}

function recordVersionCount(record: GenerationRecord | ImageRecord): number {
  return record.edits?.count ?? 0
}

/**
 * Card title. A mask run is named after its tool, not the source model.
 */
function modelTitleOf(record: ImageRecord): string {
  if (isAttachedImage(record)) {
    return TOOL_CATALOG.mask.label
  }

  return record.preset.title
}

/**
 * Source version thumb of a mask run, empty for a plain image record.
 */
function attachedThumbOf(record: ImageRecord): string {
  const attached = record.attachedTo

  if (isNil(attached)) {
    return ''
  }

  const ref = editCoverRef({ recordId: attached.recordId, versionId: attached.versionId })

  return thumbSrc({ ref, version: record.updatedAt })
}

/**
 * Version id the card shows, null when the record has no edits.
 */
export function recordCoverVersion(item: HistoryItem): string | null {
  return item.source.edits?.coverId ?? null
}

/**
 * Tool source for one card, so callers never rebuild the shape by hand.
 */
export function recordSource(item: HistoryItem): ToolRecordSource {
  if (isVideoItem(item)) {
    return { recordKind: 'video', recordId: item.recordId }
  }

  return { recordKind: 'image', recordId: item.recordId, outputId: item.id }
}

/**
 * Media ref for a stored video file, or its cover when an edit exists.
 */
function videoRef(record: GenerationRecord): string {
  const cover = recordCover(record)

  if (!isNil(cover)) {
    return cover
  }

  return `videos/${record.output?.video ?? `${record.id}.mp4`}`
}

/**
 * Download URL for a stored video file, or its cover when an edit exists.
 */
function videoSrc(record: GenerationRecord): string {
  return mediaUrl(videoRef(record))
}

/** Rounds up to the next poster bucket. */
function posterWidth(widthPx: number): number {
  return (
    POSTER_WIDTHS.find((width) => {
      return width >= widthPx
    }) ?? Math.max(...POSTER_WIDTHS)
  )
}

/** Poster thumb rounded up to a fixed bucket, defaults to the preview width. */
export function posterSrc(record: GenerationRecord, widthPx = PREVIEW_WIDTH): string | undefined {
  const cover = recordCover(record)

  if (!isNil(cover)) {
    return thumbSrc({ ref: cover, version: record.updatedAt, width: posterWidth(widthPx) })
  }

  const preview = record.output?.preview

  if (!isNil(preview) && preview !== '') {
    return thumbSrc({
      ref: `videos/${preview}`,
      version: record.updatedAt,
      width: posterWidth(widthPx),
    })
  }

  const video = record.output?.video

  if (isNil(video) || video === '') {
    return undefined
  }

  return thumbSrc({
    ref: `videos/${video}`,
    version: record.updatedAt,
    width: posterWidth(widthPx),
  })
}

/**
 * Device-pixel thumb width rounded up to the next poster width.
 * Six caches then cover the whole feed.
 */
function thumbWidthFor(mediaWidth: number, devicePixelRatio: number): number | undefined {
  if (mediaWidth <= 0) {
    return undefined
  }

  return posterWidth(mediaWidth * Math.max(devicePixelRatio, 1))
}

interface PosterForWidthParams {
  record: GenerationRecord
  mediaWidth: number
  devicePixelRatio: number
}

/** Poster sized for the rendered media width in device pixels. */
export function posterForWidth(params: PosterForWidthParams): string | undefined {
  const { record, mediaWidth, devicePixelRatio } = params

  return posterSrc(record, thumbWidthFor(mediaWidth, devicePixelRatio))
}

export interface RecordSlots {
  counts: MediaKindCounts
  slots: Map<string, RefSlot>
}

/** Reference counts and slot positions from the record snapshot order. */
export function recordSlots(record: GenerationRecord): RecordSlots {
  return referenceSlots(record.input.references, (id) => {
    return record.inputsSnapshot[id]?.kind
  })
}

/** Reference counts and slot positions for an image record, whose refs are images. */
export function imageRecordSlots(record: ImageRecord): RecordSlots {
  const snapshot = record.inputsSnapshot ?? {}

  return referenceSlots(record.input.references, (id) => {
    return snapshot[id]?.kind ?? 'image'
  })
}

/** Reference counts by kind for a record prompt. */
function recordCounts(record: GenerationRecord): MediaKindCounts {
  return recordSlots(record).counts
}

/** Stored prompt canonicalized to positional slots. */
export function canonicalPrompt(record: GenerationRecord): string {
  return canonicalizePrompt(record.input.prompt, recordCounts(record))
}

const terminalStatus = (status: ImageRecordStatus): GridItemStatus => {
  if (isImageActiveStatus(status)) {
    return status
  }

  if (status === 'cancelled') {
    return 'cancelled'
  }

  if (status === 'failed' || status === 'partial') {
    return 'failed'
  }

  return 'completed'
}

/** Images sharing one record cost: saved outputs, else the planned count. */
export function imageShareCount(record: ImageRecord): number {
  const saved = record.outputs.filter((output) => {
    return output.status === 'saved'
  }).length

  if (saved > 0) {
    return saved
  }

  return Math.max(1, record.input.count)
}

const costOf = (record: ImageRecord): number | null => {
  const total = record.cost.actualUsd ?? record.cost.estimatedUsd

  if (isNil(total)) {
    return null
  }

  return total / imageShareCount(record)
}

function hasCoverAlpha(record: ImageRecord | GenerationRecord): boolean {
  return record.edits?.hasAlpha ?? false
}

interface ItemAlphaParams {
  record: ImageRecord | GenerationRecord
  cover: string | null
  output: ImageSavedOutput | RecordOutput | null
}

function itemHasAlpha(params: ItemAlphaParams): boolean {
  const { record, cover, output } = params

  if (!isNil(cover)) {
    return hasCoverAlpha(record)
  }

  return output?.hasAlpha ?? false
}

interface SizeOutput {
  width?: number | null
  height?: number | null
}

function pixelSizeOf(output: SizeOutput | null): PixelSize | null {
  if (isNil(output) || isNil(output.width) || isNil(output.height)) {
    return null
  }

  return { width: output.width, height: output.height }
}

function imageOutputSize(output: ImageOutput): PixelSize | null {
  if (output.status !== 'saved') {
    return null
  }

  return { width: output.width, height: output.height }
}

function sourceThumbOf(tool: ToolItemMeta): string {
  if (isNil(tool.sourceUploadId)) {
    return ''
  }

  return uploadThumbUrl(tool.sourceUploadId)
}

/**
 * Source name for a tool card, with the source version unless it is the original.
 */
export function sourceLabelOf(
  tool: Pick<ToolItemMeta, 'sourceTitle' | 'sourceVersionNumber'>,
): string {
  if (isNil(tool.sourceTitle) || isRawId(tool.sourceTitle)) {
    return 'from the source'
  }

  if (isNil(tool.sourceVersionNumber) || tool.sourceVersionNumber <= 1) {
    return `from ${tool.sourceTitle}`
  }

  return `from ${tool.sourceTitle} · V${tool.sourceVersionNumber}`
}

function toolViewOf(
  record: GenerationRecord | ImageRecord,
  resultSize: PixelSize | null,
): ToolItemView | undefined {
  const tool = record.tool

  if (isNil(tool)) {
    return undefined
  }

  const line = toolEngineLine({
    role: tool.role,
    engine: tool.engine,
    inputs: tool.inputs,
    modelId: tool.modelId ?? null,
    endpointId: tool.endpointId ?? null,
  })

  const sourceThumbSrc = sourceThumbOf(tool)
  const sourceLabel = sourceLabelOf(tool)

  return {
    label: tool.label,
    engine: tool.engine,
    engineLine: line.model,
    endpointId: line.endpoint,
    sourceThumbSrc,
    sourceLabel,
    settings: toolSettingChips({
      role: tool.role,
      engine: tool.engine,
      inputs: tool.inputs,
      modelId: tool.modelId ?? null,
      engineLabel: line.engine,
      fps: tool.fps ?? null,
      resultSize,
    }),
    createdAt: record.createdAt,
  }
}

function outputImageItem(record: ImageRecord, output: ImageOutput): ImageGridItem {
  const base = {
    id: output.id,
    recordId: record.id,
    recordKind: 'image' as const,
    createdAt: record.createdAt,
    modelTitle: modelTitleOf(record),
    prompt: record.input.prompt,
    costUsd: costOf(record),
    canSelect: isSelectableOutput(output.status),
    source: record,
    output,
    tool: toolViewOf(record, imageOutputSize(output)),
  }

  if (output.status === 'pending') {
    const size = aspectSize(record.input.aspectRatio)

    return {
      ...base,
      status: terminalStatus(record.status),
      favorite: false,
      width: size.width,
      height: size.height,
      thumbSrc: attachedThumbOf(record),
      mediaSrc: '',
      previewRef: '',
      cover: null,
      versionCount: recordVersionCount(record),
      hasAlpha: hasCoverAlpha(record),
    }
  }

  if (output.status === 'failed') {
    return {
      ...base,
      status: 'failed',
      favorite: false,
      width: null,
      height: null,
      thumbSrc: attachedThumbOf(record),
      mediaSrc: '',
      previewRef: '',
      cover: null,
      versionCount: recordVersionCount(record),
      hasAlpha: hasCoverAlpha(record),
    }
  }

  const cover = recordCover(record)
  const ref = cover ?? `images/${output.file}`

  return {
    ...base,
    status: 'completed',
    favorite: output.favorite,
    width: output.width,
    height: output.height,
    thumbSrc: thumbSrc({ ref, version: record.updatedAt }),
    mediaSrc: imageMediaSrc(ref),
    previewRef: ref,
    cover,
    versionCount: recordVersionCount(record),
    hasAlpha: itemHasAlpha({ record, cover, output }),
  }
}

function placeholderItem(record: ImageRecord, index: number): ImageGridItem {
  const size = aspectSize(record.input.aspectRatio)

  return {
    id: `${record.id}:${index}`,
    recordId: record.id,
    recordKind: 'image',
    status: terminalStatus(record.status),
    createdAt: record.createdAt,
    favorite: false,
    width: size.width,
    height: size.height,
    thumbSrc: attachedThumbOf(record),
    mediaSrc: '',
    previewRef: '',
    cover: null,
    versionCount: recordVersionCount(record),
    hasAlpha: hasCoverAlpha(record),
    modelTitle: modelTitleOf(record),
    prompt: record.input.prompt,
    costUsd: costOf(record),
    canSelect: isTerminalImageRecord(record.status),
    source: record,
    output: null,
  }
}

/** Video record to one tile. */
export function videoItem(record: GenerationRecord): VideoGridItem {
  return {
    id: record.id,
    recordId: record.id,
    recordKind: 'video',
    status: record.status,
    createdAt: record.createdAt,
    favorite: record.favorite,
    width: record.output?.width ?? null,
    height: record.output?.height ?? null,
    thumbSrc: posterSrc(record) ?? '',
    mediaSrc: videoSrc(record),
    previewRef: videoRef(record),
    cover: recordCover(record),
    versionCount: recordVersionCount(record),
    hasAlpha: itemHasAlpha({ record, cover: recordCover(record), output: record.output ?? null }),
    modelTitle: record.preset.title,
    prompt: canonicalPrompt(record),
    costUsd: record.cost.actualUsd ?? record.cost.estimatedUsd,
    canSelect: isSelectable(record),
    source: record,
    tool: toolViewOf(record, pixelSizeOf(record.output ?? null)),
  }
}

interface ImageThumbForWidthParams {
  item: ImageGridItem
  mediaWidth: number
  devicePixelRatio: number
}

/** Image thumb sized for the rendered media width in device pixels. */
export function imageThumbForWidth(params: ImageThumbForWidthParams): string {
  const { item, mediaWidth, devicePixelRatio } = params
  const width = thumbWidthFor(mediaWidth, devicePixelRatio)

  if (isNil(width)) {
    return item.thumbSrc
  }

  if (!isNil(item.cover)) {
    return thumbSrc({ ref: item.cover, version: item.source.updatedAt, width })
  }

  if (item.output?.status !== 'saved') {
    return item.thumbSrc
  }

  return thumbSrc({ ref: `images/${item.output.file}`, version: item.source.updatedAt, width })
}

interface ImageItemsCache {
  all?: ImageGridItem[]
  favorite?: ImageGridItem[]
}

const imageItemsCache = new WeakMap<ImageRecord, ImageItemsCache>()

/** Image record to one tile per output, with legacy count placeholders when none exist. */
export function imageItems(record: ImageRecord, isFavoriteOnly = false): ImageGridItem[] {
  const cache = imageItemsCache.get(record) ?? {}
  const cached = isFavoriteOnly ? cache.favorite : cache.all

  if (!isNil(cached)) {
    return cached
  }

  const items = buildImageItems(record, isFavoriteOnly)

  if (isFavoriteOnly) {
    cache.favorite = items
  } else {
    cache.all = items
  }

  imageItemsCache.set(record, cache)

  return items
}

function buildImageItems(record: ImageRecord, isFavoriteOnly: boolean): ImageGridItem[] {
  if (isFavoriteOnly) {
    return record.outputs
      .filter((output) => {
        return output.status === 'saved' && output.favorite
      })
      .map((output) => {
        return outputImageItem(record, output)
      })
  }

  if (!isEmpty(record.outputs)) {
    return record.outputs.map((output) => {
      return outputImageItem(record, output)
    })
  }

  const count = Math.max(1, Math.min(record.input.count, IMAGE_COUNT_MAX))
  const isPending = isImageActive(record)

  if (!isPending) {
    return [placeholderItem(record, 0)]
  }

  return Array.from({ length: count }, (_, index) => {
    return placeholderItem(record, index)
  })
}

/** Masonry aspect from output pixels, else the record ratio, else square for images. */
export function itemAspect(item: HistoryItem): number {
  if (!isNil(item.width) && !isNil(item.height) && item.width > 0 && item.height > 0) {
    return item.width / item.height
  }

  if (!isVideoItem(item)) {
    return 1
  }

  const sides = parseAspect(videoRecordAspect(item.source))

  if (isNil(sides)) {
    return 16 / 9
  }

  return sides[0] / sides[1]
}
