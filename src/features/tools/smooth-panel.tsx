'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { type SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'
import { formatSecondsShort } from '@/lib/format'

import { type SmoothModeInfo, SmoothModeRow } from './smooth-mode-row'
import { ToolPanelFooter } from './tool-panel-footer'

const SMOOTH_MAX_FPS = 120
const SMOOTH_DEFAULT_FPS = 24
const SLOW_MOTION_NOTE = 'Slow motion removes the sound'

export type SmoothMode = (typeof SMOOTH_MOTION_MODES)[number]

const SMOOTH_2X: SmoothModeInfo = {
  mode: '2x',
  title: '2x',
  factor: 2,
  description: 'Double the frame rate',
}

const SMOOTH_ROWS: readonly SmoothModeInfo[] = [
  SMOOTH_2X,
  { mode: '4x', title: '4x', factor: 4, description: 'Quadruple the frame rate' },
  { mode: 'slow', title: 'Slow motion', factor: 1, description: SLOW_MOTION_NOTE },
]

const SMOOTH_DEFAULT_ROW = SMOOTH_2X

interface SmoothPanelProps {
  sourceFps: number | null
  durationSec: number | null
  isRunning: boolean
  onRun: (mode: SmoothMode) => void
  onClose: () => void
}

function outputFps(row: SmoothModeInfo, sourceFps: number): number {
  if (row.mode === 'slow') {
    return sourceFps
  }

  return sourceFps * row.factor
}

function outputDuration(row: SmoothModeInfo, durationSec: number | null): number | null {
  if (isNil(durationSec)) {
    return null
  }

  if (row.mode === 'slow') {
    return durationSec * 2
  }

  return durationSec
}

/**
 * Frame-rate rows with the real output figures for the current video.
 */
export function SmoothPanel(props: SmoothPanelProps) {
  const { sourceFps, durationSec, isRunning } = props
  const [mode, setMode] = useState<SmoothMode>('2x')
  const fps = sourceFps ?? SMOOTH_DEFAULT_FPS

  const selected = SMOOTH_ROWS.find((row) => {
    return row.mode === mode
  })

  const resultFps = outputFps(selected ?? SMOOTH_DEFAULT_ROW, fps)
  const resultDuration = outputDuration(selected ?? SMOOTH_DEFAULT_ROW, durationSec)
  let resultDurationLabel = '—'

  if (!isNil(resultDuration)) {
    resultDurationLabel = formatSecondsShort(resultDuration)
  }

  const handlePrimary = () => {
    props.onRun(mode)
    props.onClose()
  }

  const isPrimaryDisabled =
    isRunning ||
    SMOOTH_ROWS.some((row) => {
      return row.mode === mode && outputFps(row, fps) > SMOOTH_MAX_FPS
    })

  return (
    <div data-smooth-panel className="space-y-3">
      <p className="text-xs font-medium text-fg" title="Frame interpolation">
        Smooth motion
      </p>

      <div role="radiogroup" aria-label="Smooth motion" className="space-y-1">
        {SMOOTH_ROWS.map((row) => {
          const rowFps = outputFps(row, fps)
          const isOverMax = rowFps > SMOOTH_MAX_FPS

          return (
            <SmoothModeRow
              key={row.mode}
              row={row}
              rowFps={rowFps}
              isOverMax={isOverMax}
              isSelected={mode === row.mode}
              isDisabled={isOverMax || isRunning}
              onSelect={setMode}
            />
          )
        })}
      </div>

      <p className="text-xxs text-fg-3 tabular-nums">
        Result {resultFps} fps · {resultDurationLabel}
      </p>

      <ToolPanelFooter
        primaryLabel="Smooth"
        isPrimaryDisabled={isPrimaryDisabled}
        onCancel={props.onClose}
        onPrimary={handlePrimary}
      />
    </div>
  )
}
