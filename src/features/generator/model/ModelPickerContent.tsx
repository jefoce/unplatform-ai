'use client'

import { type ChangeEvent, useCallback, useRef, useState } from 'react'
import { isFunction, isNil } from 'lodash-es'

import type { CatalogEndpointNotice, CatalogEntry } from '@/core/catalog'
import { formatStartPrice } from '@/core/pricing/format'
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
  endpointNotices: readonly CatalogEndpointNotice[]
  selectedId: string
  isBar: boolean
  isWide: boolean
  isFetching: boolean
  onRefresh: () => void
  onSelect: (id: string) => void
}

const VIEWPORT_MARGIN_PX = 32

// Widest short row price, so a lazy price never shrinks the title column.
const PRICE_RESERVE_TEXT = formatStartPrice({
  usd: 0.0001,
  isApproximate: true,
  unit: 'second',
})

function naturalTitleWidth(title: HTMLElement): number {
  const range = document.createRange()

  if (!isFunction(range.getBoundingClientRect)) {
    return title.scrollWidth
  }

  range.selectNodeContents(title)

  const width = range.getBoundingClientRect().width

  if (width > 0) {
    return width
  }

  return title.scrollWidth
}

/**
 * Natural width of the widest row, reserving the longest price text in the
 * full list. Tool rows carry no price and reserve nothing.
 */
export function measuredWidth(content: HTMLElement): number {
  const reserveNode = content.querySelector<HTMLElement>('[data-price-reserve]')
  let reserve = reserveNode?.offsetWidth ?? 0

  for (const slot of content.querySelectorAll<HTMLElement>('[data-price-slot]')) {
    reserve = Math.max(reserve, slot.offsetWidth)
  }

  const contentRect = content.getBoundingClientRect()
  const contentLeft = contentRect.left + content.clientLeft
  const contentRight = contentLeft + content.clientWidth
  let width = 0

  for (const title of content.querySelectorAll<HTMLElement>('[data-model-title]')) {
    const price = title.closest('button')?.querySelector<HTMLElement>('[data-price-slot]')
    const priceWidth = price?.offsetWidth ?? 0
    const hasPrice = !isNil(price)
    const priceReserve = hasPrice ? reserve : 0
    const titleRect = title.getBoundingClientRect()
    const left = titleRect.left - contentLeft
    const right = contentRight - titleRect.right

    width = Math.max(width, left + naturalTitleWidth(title) + right + priceReserve - priceWidth)
  }

  return width
}

/**
 * Searchable popover body with the model groups and a refresh control.
 */
export function ModelPickerContent(props: ModelPickerContentProps) {
  const { isBar, isWide } = props
  const [query, setQuery] = useState('')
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

  // The popover mounts its content on open, so measure at attach. The price
  // reserve keeps lazy prices from resizing it, and the stored width is never
  // crossed downward, so a reopen does not jump.
  const handleContentRef = useCallback(
    (node: HTMLDivElement | null): void => {
      if (isNil(node)) {
        return
      }

      applyWidth(node)
    },
    [applyWidth],
  )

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
        {props.endpointNotices.map((notice) => {
          return (
            <p key={notice.endpointId} className="px-2 py-1 text-xs text-amber">
              {notice.message}
            </p>
          )
        })}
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
