'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { formatSecondsShort } from '@/lib/format'

import { toolPanelClass, toolRunLabel } from './panel-layout'
import { PanelToolOptions } from './panel-tool-options'
import type { ToolPanelProps } from './panels/types'
import { useSmoothPanel } from './panels/use-smooth-panel'
import { type SmoothMode, type SmoothModeInfo, SmoothModeRow } from './smooth-mode-row'
import { ToolDownloadSection } from './tool-download-section'
import { toolOptionsKey } from './tool-options-key'
import { ToolPanelFooter } from './tool-panel-footer'
import { ToolSourceRows } from './tool-source-rows'
import { useToolPanelKeyDown } from './use-panel-keydown'

const SMOOTH_MAX_FPS = 120
const SMOOTH_DEFAULT_FPS = 24
const SLOW_MOTION_NOTE = 'Slow motion removes the sound'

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

function pickMode(modes: SmoothMode[], mode: SmoothMode): SmoothMode {
  if (modes.includes(mode)) {
    return mode
  }

  return modes[0] ?? SMOOTH_DEFAULT_ROW.mode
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

function durationLabelOf(seconds: number | null): string {
  if (isNil(seconds)) {
    return '—'
  }

  return formatSecondsShort(seconds)
}

/**
 * Frame-rate rows with the real output figures for the current video.
 */
export function SmoothPanel(props: ToolPanelProps) {
  const { item, versionId } = props

  const {
    sourceFps,
    reportedFps,
    durationSec,
    isRunning,
    handleRun,
    download,
    sources,
    selectedKey,
    handleSourceSelect,
    allowedModes,
    extraOptions,
    optionValues,
    handleOptionChange,
  } = useSmoothPanel({ item, versionId })

  const [mode, setMode] = useState<SmoothMode>('2x')
  const fps = sourceFps ?? SMOOTH_DEFAULT_FPS

  const visibleRows = SMOOTH_ROWS.filter((row) => {
    return allowedModes.includes(row.mode)
  })

  const selectedMode = pickMode(allowedModes, mode)

  const selected = SMOOTH_ROWS.find((row) => {
    return row.mode === selectedMode
  })

  const row = selected ?? SMOOTH_DEFAULT_ROW
  const resultFps = reportedFps ?? outputFps(row, fps)
  const resultDurationLabel = durationLabelOf(outputDuration(row, durationSec))

  const handlePrimary = () => {
    handleRun(selectedMode)
  }

  const isPrimaryDisabled = isRunning || outputFps(row, fps) > SMOOTH_MAX_FPS

  const handleKeyDown = useToolPanelKeyDown(props.onClose, handlePrimary)

  return (
    <div
      data-smooth-panel
      className={toolPanelClass({ layout: props.layout, panel: 'w-72 space-y-3' })}
      onKeyDown={handleKeyDown}
    >
      <p className="text-xs font-medium text-fg" title="Frame interpolation">
        Smooth motion
      </p>

      <div role="radiogroup" aria-label="Smooth motion" className="space-y-1">
        {visibleRows.map((row) => {
          const rowFps = outputFps(row, fps)
          const isOverMax = rowFps > SMOOTH_MAX_FPS

          return (
            <SmoothModeRow
              key={row.mode}
              row={row}
              rowFps={rowFps}
              isOverMax={isOverMax}
              isSelected={selectedMode === row.mode}
              isDisabled={isOverMax || isRunning}
              onSelect={setMode}
            />
          )
        })}
      </div>

      <ToolSourceRows sources={sources} selectedKey={selectedKey} onSelect={handleSourceSelect} />

      <PanelToolOptions
        options={extraOptions}
        values={optionValues}
        onChange={handleOptionChange}
      />

      <p className="text-xxs text-fg-3 tabular-nums">
        Result {resultFps} fps · {resultDurationLabel}
      </p>

      <ToolDownloadSection title="Download Smooth motion model?" download={download} />

      <ToolPanelFooter
        primaryLabel={toolRunLabel({ ...props, label: 'Smooth' })}
        isPrimaryDisabled={isPrimaryDisabled}
        optionsKey={toolOptionsKey([selectedKey, selectedMode, optionValues])}
        onCancel={props.onClose}
        onPrimary={handlePrimary}
      />
    </div>
  )
}
