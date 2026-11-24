'use client'

import type { SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'

import { ModelOptionRow } from './model-option-row'

export type SmoothMode = (typeof SMOOTH_MOTION_MODES)[number]

export interface SmoothModeInfo {
  mode: SmoothMode
  title: string
  factor: number
  description: string
}

interface SmoothModeRowProps {
  row: SmoothModeInfo
  rowFps: number
  isOverMax: boolean
  isSelected: boolean
  isDisabled: boolean
  onSelect: (mode: SmoothMode) => void
}

/**
 * One frame-rate option with its output figure.
 */
export function SmoothModeRow(props: SmoothModeRowProps) {
  const { row, rowFps, isOverMax, isSelected, isDisabled } = props

  const description = isOverMax ? 'Over 120 fps' : row.description

  const handleSelect = () => {
    props.onSelect(row.mode)
  }

  return (
    <ModelOptionRow
      title={row.title}
      description={description}
      detail={`${String(rowFps)} fps`}
      isSelected={isSelected}
      isDisabled={isDisabled}
      isDownloadable={false}
      onSelect={handleSelect}
      onDownload={null}
    />
  )
}
