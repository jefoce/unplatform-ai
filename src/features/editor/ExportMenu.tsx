'use client'

import { compact, isEmpty, isNil } from 'lodash-es'
import { Upload } from 'lucide-react'

import { EXPORT_FORMAT_INFO } from '@/core/editor/export-formats'
import {
  EXPORT_FORMATS,
  exportBytes,
  type ExportFormat,
  exportProject,
  type ExportSettings,
  hasExportPicture,
} from '@/core/editor/export-settings'
import { projectDurationSec } from '@/core/editor/timeline-math'
import type { EditorProject } from '@/core/editor/types'
import { isOneOf } from '@/core/guards'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { Button } from '@/ui/Button'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { ProgressBar } from '@/ui/ProgressBar'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { changeExport, useExportSettings } from './export/export-store'
import { ExportFields } from './export/ExportFields'
import { secondsText } from './panel/format-value'
import { useExport } from './use-export'

interface ExportMenuProps {
  project: EditorProject
}

const FORMAT_OPTIONS: SegmentedOption<ExportFormat>[] = EXPORT_FORMATS.map((format) => {
  return { value: format, label: EXPORT_FORMAT_INFO[format].label }
})

function handleFormat(value: string): void {
  if (isOneOf(EXPORT_FORMATS, value)) {
    changeExport({ format: value })
  }
}

/** What the file will be, in one line. The size shows only when the settings fix it. */
function fileText(project: EditorProject, settings: ExportSettings): string {
  const { size, fps } = exportProject(project, settings)
  const bytes = exportBytes(project, settings)
  const parts: string[] = []

  if (hasExportPicture(settings)) {
    parts.push(`${size.width} x ${size.height}`, `${fps} fps`)
  }

  parts.push(secondsText(projectDurationSec(project)))

  if (!isNil(bytes)) {
    parts.push(`about ${formatBytes(bytes)}`)
  }

  return compact(parts).join(' · ')
}

/** Format, its settings, and the progress of the running export. */
export function ExportMenu(props: ExportMenuProps) {
  const { project } = props

  const settings = useExportSettings((state) => {
    return state.settings
  })

  const { isRunning, lastFile, handleStart, handleSaveAgain, handleCancel, ...run } =
    useExport(project)

  const { format } = settings
  const isEmptyProject = isEmpty(project.clips)
  const percent = Math.round(run.percent)
  const label = isRunning ? `Exporting ${percent}%` : 'Export'

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="primary"
          disabled={isEmptyProject}
          aria-label={label}
          title={label}
          data-export-open
          // Shrinking a button this small moves its icon by a pixel.
          className={cn('h-8 active:scale-100', !isRunning && 'w-9 px-0')}
        >
          {!isRunning && <Upload size={15} aria-hidden />}
          {isRunning && <span className="tabular-nums">{percent}%</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 flex-col gap-3 p-3">
        <SegmentedControl
          options={FORMAT_OPTIONS}
          value={format}
          onChange={handleFormat}
          size="sm"
        />
        <p className="text-xs text-fg-3">{EXPORT_FORMAT_INFO[format].detail}</p>
        <div data-export-fields className="flex flex-col gap-1">
          <ExportFields settings={settings} />
        </div>
        <p data-export-summary className="text-xs text-fg-2 tabular-nums">
          {fileText(project, settings)}
        </p>
        {isRunning && (
          <>
            <ProgressBar value={percent / 100} label="Export progress" />
            <Button onClick={handleCancel}>Cancel</Button>
          </>
        )}
        {!isRunning && !isNil(lastFile) && (
          <Button onClick={handleSaveAgain} data-export-save-again>
            Save {lastFile.name}.{lastFile.ext}
            {lastFile.isSaved && ' again'}
          </Button>
        )}
        {!isRunning && (
          <Button variant="primary" data-export-start onClick={handleStart}>
            Export {EXPORT_FORMAT_INFO[format].label}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}
