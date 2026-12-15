'use client'

import { SMOOTH_MODE_SPEC } from '@/core/tools/tool-option-choice-specs'

import {
  SMOOTH_MAX_FPS,
  type SmoothMode,
  type SmoothModeInfo,
  SmoothModeRow,
  smoothOutputFps,
} from './smooth-mode-row'

interface SmoothModeRowsProps {
  rows: readonly SmoothModeInfo[]
  fps: number
  selectedMode: SmoothMode
  onSelect: (mode: SmoothMode) => void
}

/**
 * Frame interpolation options for the current video.
 */
export function SmoothModeRows(props: SmoothModeRowsProps) {
  const { rows, fps, selectedMode } = props

  return (
    <>
      <p className="text-xs font-medium text-fg" title="Frame interpolation">
        Smooth motion
      </p>

      <div role="radiogroup" aria-label={SMOOTH_MODE_SPEC.label} className="space-y-1">
        {rows.map((row) => {
          const rowFps = smoothOutputFps(row, fps)
          const isOverMax = rowFps > SMOOTH_MAX_FPS

          return (
            <SmoothModeRow
              key={row.mode}
              row={row}
              rowFps={rowFps}
              isOverMax={isOverMax}
              isSelected={selectedMode === row.mode}
              isDisabled={isOverMax}
              onSelect={props.onSelect}
            />
          )
        })}
      </div>
    </>
  )
}
