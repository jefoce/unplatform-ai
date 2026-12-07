'use client'

import { type MouseEvent, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { DETAILS_MIN_WIDTH, ROW_MIN_HEIGHT } from '@/core/constants'
import { isOwnEvent } from '@/lib/events'
import type { VideoGridItem } from '@/lib/feed/output-items'

import { DetailsPanel } from '../details/DetailsPanel'
import { useSelectionItem } from '../selection/use-selection-item'
import { HistoryRowMedia } from './HistoryRowMedia'

interface HistoryRowProps {
  item: VideoGridItem
  onMeasuredHeight: (id: string, height: number) => void
}

/**
 * List row: 16:9 media left, details right.
 * The row grows to the taller of the media and the details panel.
 */
export function HistoryRow(props: HistoryRowProps) {
  const { item, onMeasuredHeight } = props
  const isCompleted = item.status === 'completed'
  const rowRef = useRef<HTMLDivElement>(null)

  const { selected: isSelected, selecting: isSelecting, select } = useSelectionItem(item.id)

  useEffect(() => {
    const node = rowRef.current

    if (isNil(node)) {
      return
    }

    const measure = () => {
      const panel = node.querySelector<HTMLElement>('[data-details-panel]')
      const rowBox = node.parentElement
      let rowPadding = 0

      if (!isNil(rowBox)) {
        rowPadding = Number.parseFloat(getComputedStyle(rowBox).paddingTop)
      }

      let panelHeight = 0

      if (!isNil(panel)) {
        panelHeight = panel.scrollHeight + (panel.offsetHeight - panel.clientHeight) + rowPadding
      }

      onMeasuredHeight(
        item.id,
        Math.ceil(Math.max(node.getBoundingClientRect().height, panelHeight)),
      )
    }

    measure()

    if (typeof ResizeObserver === 'undefined') {
      return
    }

    const observer = new ResizeObserver(measure)
    const mutations = new MutationObserver(measure)

    observer.observe(node)
    mutations.observe(node, { childList: true, subtree: true, attributes: true })

    return () => {
      observer.disconnect()
      mutations.disconnect()
    }
  }, [item.id, onMeasuredHeight])

  const handleSelect = (event: MouseEvent<HTMLDivElement>) => {
    const isRowClick =
      isOwnEvent(event) && !(event.target as HTMLElement).closest('button, a, input')

    if (!isRowClick) {
      return
    }

    if (event.shiftKey && item.canSelect) {
      select(true)

      return
    }

    if (isSelecting && item.canSelect) {
      select(false)
    }
  }

  return (
    <div
      ref={rowRef}
      className="group/card flex w-full items-stretch gap-3"
      data-demo-record={item.recordId}
      style={{
        minHeight: ROW_MIN_HEIGHT,
        height: '100%',
        contentVisibility: 'auto',
        containIntrinsicSize: `auto ${String(ROW_MIN_HEIGHT)}px`,
      }}
    >
      <HistoryRowMedia
        item={item}
        isCompleted={isCompleted}
        isSelected={isSelected}
        isSelecting={isSelecting}
        onSelect={handleSelect}
      />

      {isNil(item.toolRunId) && (
        <div className="flex flex-1 self-stretch" style={{ minWidth: DETAILS_MIN_WIDTH }}>
          <DetailsPanel item={item} isCompact />
        </div>
      )}
    </div>
  )
}
