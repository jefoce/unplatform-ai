'use client'

import { Columns3, Grid2x2, List } from 'lucide-react'

import { CONTROL_HEIGHT_CLASSES } from '@/ui/control-size'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { HISTORY_VIEWS, type HistoryView } from './view-store'

const OPTIONS = [
  { value: 'list', label: 'List', icon: <List size={14} aria-hidden /> },
  { value: 'grid', label: 'Grid', icon: <Grid2x2 size={14} aria-hidden /> },
  { value: 'masonry', label: 'Masonry', icon: <Columns3 size={14} aria-hidden /> },
] satisfies SegmentedOption<HistoryView>[]

interface ViewToggleProps {
  view: HistoryView
  onViewChange: (view: HistoryView) => void
  views?: readonly HistoryView[]
}

/**
 * List, grid and masonry switch for the history feed.
 */
export function ViewToggle(props: ViewToggleProps) {
  const { view, views = HISTORY_VIEWS } = props

  const options = OPTIONS.filter((option) => {
    return views.includes(option.value)
  })

  return (
    <SegmentedControl
      label="View"
      options={options}
      value={view}
      onChange={props.onViewChange}
      className={`shrink-0 p-0 ${CONTROL_HEIGHT_CLASSES.md}`}
    />
  )
}
