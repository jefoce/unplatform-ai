'use client'

import { isNil } from 'lodash-es'

import { showPrice } from '@/core/pricing/visibility'
import { recordSource } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { ModelIcon } from '@/features/shared/ModelIcon'
import { cn } from '@/lib/cn'
import {
  type HistoryItem,
  type ImageGridItem,
  isImageItem,
  isVideoItem,
} from '@/lib/feed/output-items'
import { SETTING_CHIP_CLASSES } from '@/ui/Chip'
import { EndpointBadge } from '@/ui/EndpointBadge'
import { Tooltip } from '@/ui/Tooltip'

import { type CostInfo, costInfo, imageCostInfo } from './details-info'
import { DetailsGenerationId } from './DetailsGenerationId'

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

/**
 * Cost text and note for either kind, with the matching record shape.
 */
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

interface DetailsPanelHeaderProps {
  item: HistoryItem
  displayItem: ImageGridItem | null

  /**
   * Keeps the model chip and price clear of the viewer close button.
   */
  hasTopRightInset: boolean
}

/**
 * Model, price and generation id for one grid item.
 */
export function DetailsPanelHeader(props: DetailsPanelHeaderProps) {
  const { item, displayItem, hasTopRightInset } = props
  const current = displayItem ?? item
  const header = panelHeader(current)
  const generationId = generationIdOf(current)

  return (
    <>
      <div
        className={cn(
          'flex shrink-0 items-center justify-between gap-2',
          hasTopRightInset && 'pr-10',
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-fg">
          <ModelIcon
            modelId={header.title}
            title={header.title}
            isTool={!isNil(current.tool)}
            size={14}
            fallback={null}
          />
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
    </>
  )
}
