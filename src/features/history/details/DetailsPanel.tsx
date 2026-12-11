'use client'

import { isNil } from 'lodash-es'

import type { ToolItemView } from '@/core/feed/grid-item'
import { showPrice } from '@/core/pricing/visibility'
import { canonicalizePrompt } from '@/core/prompt-tokens'
import { recordSource } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { isGenerationActiveStatus } from '@/core/types'
import { cn } from '@/lib/cn'
import {
  type HistoryItem,
  type ImageGridItem,
  imageRecordSlots,
  isImageItem,
  isVideoItem,
  recordSlots,
} from '@/lib/feed/output-items'
import { useNow } from '@/lib/use-now'
import { SETTING_CHIP_CLASSES } from '@/ui/Chip'
import { EndpointBadge } from '@/ui/EndpointBadge'
import { Tooltip } from '@/ui/Tooltip'

import { type CostInfo, costInfo, imageCostInfo } from './details-info'
import { DetailsActions } from './DetailsActions'
import { DetailsGenerationId } from './DetailsGenerationId'
import { DetailsPrompt } from './DetailsPrompt'
import { DetailsSettings } from './DetailsSettings'
import { DetailsSource } from './DetailsSource'
import { ImageActions } from './ImageActions'
import { ImageSettings } from './ImageSettings'
import { InputThumbs } from './InputThumbs'
import { imageReferenceThumbItems, thumbItems } from './thumb-item'
import { ToolDetails } from './ToolDetails'
import {
  maskDisplayItemOf,
  shownImageItem,
  useMaskVersionGeneration,
} from './use-mask-version-generation'
import { VersionList } from './VersionList'

interface DetailsPanelProps {
  item: HistoryItem
  onDeleted?: () => void

  /**
   * Keeps the model chip and price clear of the viewer close button.
   */
  topRightInset?: boolean

  /**
   * Drops the full-height viewer layout for a list row.
   */
  isCompact?: boolean
}

const PANEL_CLASSES =
  'relative flex w-full flex-col gap-3 overflow-hidden rounded-control border border-line bg-page-2 p-3'

function panelClasses(isCompact: boolean): string {
  if (isCompact) {
    return `${PANEL_CLASSES} pb-3`
  }

  return `${PANEL_CLASSES} h-full min-h-0 pb-4`
}

interface PanelHeader {
  badge: string | null
  title: string
  costText: string
  costNote: string
}

function isLocalFree(record: GenerationRecord | ImageRecord, usd: number | null): boolean {
  return !showPrice(recordSource(record), usd)
}

function costTextFor(record: GenerationRecord | ImageRecord, text: string): string {
  const usd = record.cost.actualUsd ?? record.cost.estimatedUsd

  if (isLocalFree(record, usd)) {
    return ''
  }

  return text
}

/** Cost text and note for either kind, with the matching record shape. */
function headerCost(item: HistoryItem): CostInfo {
  if (isVideoItem(item)) {
    return costInfo(item.source)
  }

  return imageCostInfo(item)
}

/**
 * Model, price and its note for either kind.
 * Local zero prices are hidden.
 */
function panelHeader(item: HistoryItem): PanelHeader {
  const source = recordSource(item.source)
  const cost = headerCost(item)

  if (!isNil(item.tool)) {
    return { badge: null, title: item.tool.label, costText: cost.text, costNote: cost.note }
  }

  return {
    badge: source.badge,
    title: source.presetTitle,
    costText: costTextFor(item.source, cost.text),
    costNote: cost.note,
  }
}

/**
 * Provider generation id, images only. Video keeps it on the job instead.
 */
function generationIdOf(item: HistoryItem): string | null {
  if (!isImageItem(item)) {
    return null
  }

  return item.source.cost.usage?.generationId ?? null
}

interface VideoBodyParams {
  record: GenerationRecord
  isActive: boolean
  now: number
  tool: ToolItemView | undefined
  isPlaceholder: boolean
  onDeleted?: () => void
  isCompact?: boolean
}

/**
 * Prompt, inputs, settings and actions for one video record.
 */
function videoBody(params: VideoBodyParams) {
  const { record, isActive, now, isCompact, tool, isPlaceholder } = params
  const { counts, slots } = recordSlots(record)
  const plain = canonicalizePrompt(record.input.prompt, counts)

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3">
        {isNil(tool) && (
          <DetailsPrompt
            plain={plain}
            counts={counts}
            slots={slots}
            snapshot={record.inputsSnapshot}
          />
        )}
        {!isNil(tool) && <ToolDetails tool={tool} />}
        {isNil(tool) && <InputThumbs items={thumbItems(record)} />}
        {isNil(tool) && <DetailsSettings record={record} />}
      </div>
      <VersionList
        recordId={record.id}
        recordKind="video"
        hasEdits={!isNil(record.edits)}
        isCompact={isCompact}
      />
      {!isPlaceholder && (
        <div data-details-footer="" className="mt-auto shrink-0">
          <DetailsActions
            record={record}
            isActive={isActive}
            now={now}
            onDeleted={params.onDeleted}
          />
        </div>
      )}
    </>
  )
}

/**
 * Prompt, supported settings and actions for one image output.
 */
function imageBody(params: ImageBodyParams) {
  const { item, isCompact, displayItem = null } = params
  const shown = shownImageItem(item, displayItem)
  const { tool } = shown
  const { counts, slots } = imageRecordSlots(shown.source)
  const plain = canonicalizePrompt(shown.source.input.prompt, counts)

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3">
        {isNil(tool) && (
          <DetailsPrompt
            plain={plain}
            counts={counts}
            slots={slots}
            snapshot={shown.source.inputsSnapshot ?? {}}
          />
        )}
        {!isNil(tool) && <ToolDetails tool={tool} />}
        {isNil(tool) && <InputThumbs items={imageReferenceThumbItems(shown.source)} />}
        {isNil(tool) && <ImageSettings item={shown} />}
      </div>
      <VersionList
        recordId={item.recordId}
        recordKind="image"
        hasEdits={!isNil(item.source.edits)}
        isCompact={isCompact}
      />
      {isNil(item.toolRunId) && (
        <div data-details-footer="" className="mt-auto shrink-0">
          <ImageActions item={item} onDeleted={params.onDeleted} />
        </div>
      )}
    </>
  )
}

interface ImageBodyParams {
  item: ImageGridItem
  displayItem?: ImageGridItem | null
  onDeleted?: () => void
  isCompact?: boolean
}

interface BodyParams {
  item: HistoryItem
  isActive: boolean
  now: number
  displayItem?: ImageGridItem | null
  onDeleted?: () => void
  isCompact?: boolean
}

function body(params: BodyParams) {
  if (isVideoItem(params.item)) {
    return videoBody({
      record: params.item.source,
      isActive: params.isActive,
      now: params.now,
      tool: params.item.tool,
      isPlaceholder: !isNil(params.item.toolRunId),
      onDeleted: params.onDeleted,
      isCompact: params.isCompact,
    })
  }

  return imageBody({
    item: params.item,
    displayItem: params.displayItem,
    onDeleted: params.onDeleted,
    isCompact: params.isCompact,
  })
}

/**
 * Details for one grid item, video or image.
 */
export function DetailsPanel(props: DetailsPanelProps) {
  const { item, isCompact = false, topRightInset: hasTopRightInset = false } = props
  const isActive = isVideoItem(item) && isGenerationActiveStatus(item.source.status)
  const now = useNow(isActive)
  const { tool } = item
  const maskView = useMaskVersionGeneration(item.recordId, !isVideoItem(item))
  const displayItem = maskDisplayItemOf(maskView)
  const header = panelHeader(displayItem ?? item)
  const generationId = generationIdOf(item)

  return (
    <div data-details-panel="" className={panelClasses(isCompact)}>
      <div
        className={cn(
          'flex shrink-0 items-center justify-between gap-2',
          hasTopRightInset && 'pr-10',
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-fg">
          {!isNil(header.badge) && <EndpointBadge badge={header.badge} />}
          {header.title}
        </span>
        {header.costText !== '' && (
          <Tooltip content={header.costNote}>
            <span
              data-price-pill
              className={`${SETTING_CHIP_CLASSES} min-w-0 truncate border border-divider bg-transparent text-fg`}
            >
              {header.costText}
            </span>
          </Tooltip>
        )}
      </div>

      {!isNil(generationId) && <DetailsGenerationId generationId={generationId} />}

      {isNil(tool) && <DetailsSource record={item.source} />}

      {body({
        item,
        isActive,
        now,
        displayItem,
        onDeleted: props.onDeleted,
        isCompact,
      })}
    </div>
  )
}
