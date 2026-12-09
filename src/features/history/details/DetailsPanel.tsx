'use client'

import { isNil } from 'lodash-es'

import { formatUsd } from '@/core/pricing/format'
import { showPrice } from '@/core/pricing/visibility'
import { canonicalizePrompt } from '@/core/prompt-tokens'
import { recordSource } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { ACTIVE_STATUSES } from '@/core/types'
import { cn } from '@/lib/cn'
import {
  type HistoryItem,
  type ImageGridItem,
  imageRecordSlots,
  isVideoItem,
  recordSlots,
} from '@/lib/feed/output-items'
import { useNow } from '@/lib/use-now'
import { EndpointBadge } from '@/ui/EndpointBadge'
import { Tooltip } from '@/ui/Tooltip'

import { type CostInfo, costInfo, imageCostInfo } from './details-info'
import { DetailsActions } from './DetailsActions'
import { DetailsPrompt } from './DetailsPrompt'
import { DetailsSettings } from './DetailsSettings'
import { DetailsSource } from './DetailsSource'
import { ImageActions } from './ImageActions'
import { ImageSettings } from './ImageSettings'
import { InputThumbs } from './InputThumbs'
import { imageReferenceThumbItems, thumbItems } from './thumb-item'
import { ToolDetails } from './ToolDetails'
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

function isLocalFree(record: GenerationRecord | ImageRecord, usd: number): boolean {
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

/** Model, price and its note for either kind. Local zero prices are hidden. */
function panelHeader(item: HistoryItem): PanelHeader {
  const source = recordSource(item.source)
  const cost = headerCost(item)

  return {
    badge: source.badge,
    title: source.presetTitle,
    costText: costTextFor(item.source, cost.text),
    costNote: cost.note,
  }
}

interface VideoBodyParams {
  record: GenerationRecord
  isActive: boolean
  now: number
  onDeleted?: () => void
  isCompact?: boolean
}

/**
 * Prompt, inputs, settings and actions for one video record.
 */
function videoBody(params: VideoBodyParams) {
  const { record, isActive, now, isCompact } = params
  const { counts, slots } = recordSlots(record)
  const plain = canonicalizePrompt(record.input.prompt, counts)

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3">
        <DetailsPrompt
          plain={plain}
          counts={counts}
          slots={slots}
          snapshot={record.inputsSnapshot}
        />
        <InputThumbs items={thumbItems(record)} />
        <DetailsSettings record={record} />
      </div>
      <VersionList
        recordId={record.id}
        recordKind="video"
        hasEdits={!isNil(record.edits)}
        isCompact={isCompact}
      />
      <div data-details-footer="" className="mt-auto shrink-0">
        <DetailsActions
          record={record}
          isActive={isActive}
          now={now}
          onDeleted={params.onDeleted}
        />
      </div>
    </>
  )
}

/**
 * Prompt, supported settings and actions for one image output.
 */
function imageBody(params: ImageBodyParams) {
  const { item, isCompact } = params
  const { counts, slots } = imageRecordSlots(item.source)
  const plain = canonicalizePrompt(item.source.input.prompt, counts)

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3">
        <DetailsPrompt
          plain={plain}
          counts={counts}
          slots={slots}
          snapshot={item.source.inputsSnapshot ?? {}}
        />
        <InputThumbs items={imageReferenceThumbItems(item.source)} />
        <ImageSettings item={item} />
      </div>
      <VersionList
        recordId={item.recordId}
        recordKind="image"
        hasEdits={!isNil(item.source.edits)}
        isCompact={isCompact}
      />
      <div data-details-footer="" className="mt-auto shrink-0">
        <ImageActions item={item} onDeleted={params.onDeleted} />
      </div>
    </>
  )
}

interface ImageBodyParams {
  item: ImageGridItem
  onDeleted?: () => void
  isCompact?: boolean
}

interface BodyParams {
  item: HistoryItem
  isActive: boolean
  now: number
  onDeleted?: () => void
  isCompact?: boolean
}

function body(params: BodyParams) {
  if (isVideoItem(params.item)) {
    return videoBody({
      record: params.item.source,
      isActive: params.isActive,
      now: params.now,
      onDeleted: params.onDeleted,
      isCompact: params.isCompact,
    })
  }

  return imageBody({
    item: params.item,
    onDeleted: params.onDeleted,
    isCompact: params.isCompact,
  })
}

/**
 * Details for one grid item, video or image.
 */
export function DetailsPanel(props: DetailsPanelProps) {
  const { item, isCompact = false, topRightInset: hasTopRightInset = false } = props
  const isActive = isVideoItem(item) && ACTIVE_STATUSES.includes(item.source.status)
  const now = useNow(isActive)

  if (!isNil(item.tool)) {
    return (
      <div data-details-panel="" className={panelClasses(isCompact)}>
        <div
          className={cn(
            'flex shrink-0 items-center justify-between gap-2',
            hasTopRightInset && 'pr-10',
          )}
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-fg">
            {item.tool.label}
          </span>
          <Tooltip content="Tool runs are free">
            <span className="inline-flex h-6 min-w-0 items-center truncate rounded-control border border-divider bg-transparent pr-2 pl-1.5 text-xxs font-semibold text-fg">
              {formatUsd(item.tool.costUsd)}
            </span>
          </Tooltip>
        </div>

        <ToolDetails tool={item.tool} />
      </div>
    )
  }

  const header = panelHeader(item)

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
            <span className="inline-flex h-6 min-w-0 items-center truncate rounded-control border border-divider bg-transparent pr-2 pl-1.5 text-xxs font-semibold text-fg">
              {header.costText}
            </span>
          </Tooltip>
        )}
      </div>

      <DetailsSource record={item.source} />

      {body({ item, isActive, now, onDeleted: props.onDeleted, isCompact })}
    </div>
  )
}
