'use client'

import { SlidersHorizontal } from 'lucide-react'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { stageVersionIdOf } from '@/features/shared/history-version-store'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import type { HistoryItem } from '@/lib/feed/history-item'

import { openGradeForItem } from './grade/grade-editor-store'

interface GradePillProps {
  item: HistoryItem
}

const { label } = TOOL_CATALOG.grade

/**
 * Opens the light, color and film settings of the version on show. It sits beside Tools,
 * because it needs no model and changes the picture at once.
 */
export function GradePill(props: GradePillProps) {
  const { item } = props

  const handleOpen = (): void => {
    openGradeForItem(item, stageVersionIdOf({ item }))
  }

  return (
    <button
      type="button"
      aria-label={label}
      data-grade-open
      className={STAGE_PILL_CLASSES}
      onClick={handleOpen}
    >
      <SlidersHorizontal size={16} aria-hidden />
      {label}
    </button>
  )
}
