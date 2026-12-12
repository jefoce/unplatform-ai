'use client'

import { type ChangeEvent, useLayoutEffect, useRef, useState } from 'react'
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

/**
 * Searchable popover body with the model groups and a refresh control.
 */
export function ModelPickerContent(props: ModelPickerContentProps) {
  const { isBar, isWide } = props
  const [query, setQuery] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const visible = visibleGroups(searchGroups(props.groups, query))

  const handleQueryChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.target.value)
  }

  // The scroll list is an inline-size query container, so it cannot report its
  // content width to the popover. Measure the titles and set the width instead.
  useLayoutEffect(() => {
    const content = contentRef.current

    if (isNil(content)) {
      return
    }

    let width = 0

    for (const title of content.querySelectorAll('[data-model-title]')) {
      width = Math.max(width, content.clientWidth - title.clientWidth + title.scrollWidth)
    }

    if (width > 0) {
      content.style.width = `${String(width)}px`
    }
  })

  return (
    <PopoverContent
      ref={contentRef}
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
