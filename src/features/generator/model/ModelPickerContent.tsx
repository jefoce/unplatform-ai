'use client'

import { type ChangeEvent, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import { cn } from '@/lib/cn'
import { Input } from '@/ui/form/Input'
import { PopoverContent } from '@/ui/Popover'

import { ModelGroupList } from './ModelGroupList'
import { ModelRefreshButton } from './ModelRefreshButton'
import type { PickerGroup } from './picker-groups'
import { contentWidth, popoverSide, searchGroups, visibleGroups } from './picker-view'

interface ModelPickerContentProps {
  groups: readonly PickerGroup[]
  entries: ReadonlyMap<string, CatalogEntry>
  selectedId: string
  isBar: boolean
  isWide: boolean
  isFetching: boolean
  onRefresh: () => void
  onSelect: (id: string) => void
}

const VIEWPORT_MARGIN_PX = 32
const PRICE_RESERVE_TEXT = 'from ≈ $0.000/s'

/**
 * Natural width of the widest row, with the price column reserved for the
 * longest text. Tool rows carry no price and reserve nothing.
 */
function measuredWidth(content: HTMLElement): number {
  const reserveNode = content.querySelector<HTMLElement>('[data-price-reserve]')
  const reserve = reserveNode?.offsetWidth ?? 0
  let width = 0

  for (const title of content.querySelectorAll<HTMLElement>('[data-model-title]')) {
    const price = title.closest('button')?.querySelector<HTMLElement>('[data-price-slot]')
    const priceWidth = price?.offsetWidth ?? 0
    let priceReserve = 0

    if (!isNil(price)) {
      priceReserve = reserve
    }

    const deficit = content.clientWidth - title.clientWidth + title.scrollWidth

    width = Math.max(width, deficit + priceReserve - priceWidth)
  }

  return width
}

/**
 * Searchable popover body with the model groups and a refresh control.
 */
export function ModelPickerContent(props: ModelPickerContentProps) {
  const { isBar, isWide } = props
  const [query, setQuery] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const widthRef = useRef(0)
  const visible = visibleGroups(searchGroups(props.groups, query))

  const handleQueryChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.target.value)
  }

  // The price column is reserved for the longest text, so lazy prices never
  // resize the menu. The width only grows, so typing and reopening keep it.
  const applyWidth = useCallback((content: HTMLElement): void => {
    const width = measuredWidth(content)

    if (width <= 0) {
      return
    }

    const cap = window.innerWidth - VIEWPORT_MARGIN_PX
    const capped = Math.min(Math.ceil(width), cap)
    const next = Math.max(widthRef.current, capped)

    content.style.width = `${String(next)}px`
    content.style.maxWidth = `${String(cap)}px`
    widthRef.current = next
  }, [])

  // The popover mounts its content on open, so measure at attach and reapply
  // the stored width on every reopen.
  const handleContentRef = useCallback(
    (node: HTMLDivElement | null): void => {
      contentRef.current = node

      if (isNil(node)) {
        return
      }

      applyWidth(node)
    },
    [applyWidth],
  )

  // Lazy prices and catalog titles arrive after the first attach.
  useLayoutEffect(() => {
    const content = contentRef.current

    if (isNil(content)) {
      return
    }

    applyWidth(content)
  }, [applyWidth, props.groups, props.entries])

  return (
    <PopoverContent
      ref={handleContentRef}
      data-model-menu
      side={popoverSide({ isBar, isWide })}
      align="start"
      sideOffset={12}
      collisionPadding={16}
      className={cn(
        'flex max-h-[min(70vh,var(--radix-popover-content-available-height))] flex-col gap-1',
        contentWidth(isBar),
      )}
    >
      <div className="relative shrink-0">
        <Input
          autoFocus
          value={query}
          onChange={handleQueryChange}
          placeholder="Search..."
          aria-label="Search models"
          className="pr-9"
        />
        <span
          aria-hidden
          data-price-reserve
          className="pointer-events-none invisible absolute top-0 left-0 text-xs whitespace-nowrap tabular-nums"
        >
          {PRICE_RESERVE_TEXT}
        </span>
        <ModelRefreshButton isFetching={props.isFetching} onRefresh={props.onRefresh} />
      </div>
      <div className="@container min-h-0 flex-1 space-y-1 overflow-y-auto">
        <ModelGroupList
          groups={visible}
          entries={props.entries}
          selectedId={props.selectedId}
          onSelect={props.onSelect}
        />
      </div>
    </PopoverContent>
  )
}
