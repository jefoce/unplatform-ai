'use client'

import { isNil } from 'lodash-es'

import type { EndpointOverviewEntry } from '@/core/api/endpoints'
import { showPrice } from '@/core/pricing/visibility'
import { recordSource } from '@/core/record-source'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { useEndpointsSnapshot } from '@/features/shared/endpoints-status-context'
import { ModelIcon } from '@/features/shared/ModelIcon'
import { toolIcon } from '@/features/tools/tool-menu-items'
import { endpointById } from '@/lib/api/endpoints-status'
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

import { type CostInfo, costInfo, imageCostInfo, visibleCostText } from './details-info'
import { DetailsGenerationId } from './DetailsGenerationId'

interface PanelHeader {
  badge: string | null
  title: string
  costText: string
  costNote: string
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
function toolCostText(item: HistoryItem, cost: CostInfo): string {
  if (item.tool?.engine !== 'custom') {
    return cost.text
  }

  const usd = item.source.cost.actualUsd ?? item.source.cost.estimatedUsd

  if (!showPrice({ local: true }, usd)) {
    return ''
  }

  return cost.text
}

function toolBadgeOf(
  item: HistoryItem,
  endpoints: readonly EndpointOverviewEntry[],
): string | null {
  if (isNil(item.tool)) {
    return null
  }

  return endpointById(endpoints, item.tool.endpointId)?.badge ?? null
}

function panelHeader(item: HistoryItem, toolBadge: string | null): PanelHeader {
  const source = recordSource(item.source)
  const cost = headerCost(item)

  if (!isNil(item.tool)) {
    return {
      badge: toolBadge,
      title: item.tool.label,
      costText: toolCostText(item, cost),
      costNote: cost.note,
    }
  }

  return {
    badge: source.badge,
    title: source.presetTitle,
    costText: visibleCostText(item.source, cost.text),
    costNote: cost.note,
  }
}

/**
 * Tool kind behind an item's tool run, null for a model item.
 */
function toolKindOf(item: HistoryItem): ToolKind | null {
  const tool = item.source.tool

  if (isNil(tool)) {
    return null
  }

  return toolKindForRole(tool.role)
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
  const { endpoints } = useEndpointsSnapshot()
  const header = panelHeader(current, toolBadgeOf(current, endpoints))
  const generationId = generationIdOf(current)
  const isTool = !isNil(current.tool)
  const toolKind = toolKindOf(current)

  return (
    <>
      <div
        className={cn(
          'flex shrink-0 items-center justify-between gap-2',
          hasTopRightInset && 'pr-10',
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-fg">
          {!isNil(toolKind) && toolIcon(toolKind, 14)}
          {!isTool && isNil(header.badge) && (
            <ModelIcon modelId={header.title} title={header.title} size={14} fallback={null} />
          )}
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
