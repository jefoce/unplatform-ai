'use client'

import type { SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'

import { ModelOptionRow } from './model-option-row'

export type SmoothMode = (typeof SMOOTH_MOTION_MODES)[number]

export const SMOOTH_MAX_FPS = 120

export interface SmoothModeInfo {
  mode: SmoothMode
  title: string
  factor: number
  description: string
}

/**
 * Output frame rate for one option.
 */
export function smoothOutputFps(row: SmoothModeInfo, sourceFps: number): number {
  if (row.mode === 'slow') {
    return sourceFps
  }

  return sourceFps * row.factor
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
      isOutdated={false}
      onSelect={handleSelect}
      onDownload={null}
    />
  )
}
