'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { formatSecondsShort } from '@/lib/format'

import { TOOL_PANEL_ROOMY_CLASSES, toolPanelClass, toolRunLabel } from './panel-layout'
import { PanelToolOptions } from './panel-tool-options'
import type { ToolPanelProps } from './panels/types'
import { useSmoothPanel } from './panels/use-smooth-panel'
import {
  SMOOTH_MAX_FPS,
  type SmoothMode,
  type SmoothModeInfo,
  smoothOutputFps,
} from './smooth-mode-row'
import { SmoothModeRows } from './smooth-mode-rows'
import { ToolDownloadSection } from './tool-download-section'
import { toolOptionsKey } from './tool-options-key'
import { ToolPanelFooter } from './tool-panel-footer'
import { ToolSourceRows } from './tool-source-rows'
import { useToolPanelKeyDown } from './use-panel-keydown'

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
    isSourcesLoading,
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
  const resultFps = reportedFps ?? smoothOutputFps(row, fps)
  const resultDurationLabel = durationLabelOf(outputDuration(row, durationSec))

  const handlePrimary = () => {
    handleRun(selectedMode)
  }

  const isPrimaryDisabled = isRunning || smoothOutputFps(row, fps) > SMOOTH_MAX_FPS

  const handleKeyDown = useToolPanelKeyDown(props.onClose, handlePrimary)

  return (
    <div
      data-smooth-panel
      className={toolPanelClass({ layout: props.layout, panel: TOOL_PANEL_ROOMY_CLASSES })}
      onKeyDown={handleKeyDown}
    >
      <ToolSourceRows
        sources={sources}
        isLoading={isSourcesLoading}
        selectedKey={selectedKey}
        onSelect={handleSourceSelect}
      />

      <SmoothModeRows
        rows={visibleRows}
        fps={fps}
        selectedMode={selectedMode}
        isRunning={isRunning}
        onSelect={setMode}
      />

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
