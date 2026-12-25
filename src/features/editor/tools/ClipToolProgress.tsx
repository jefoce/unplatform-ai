'use client'

import { isNil } from 'lodash-es'

import { ToolCancelButton } from '@/features/tools/ToolCancelButton'

import type { ClipRun } from './use-clip-run'

interface ClipToolProgressProps {
  run: ClipRun
}

/** Takes the place of the run button while the tool works. */
export function ClipToolProgress(props: ClipToolProgressProps) {
  const { text, progress, cancel } = props.run

  return (
    <div data-clip-tool-progress className="flex h-11 items-center gap-3">
      <span className="min-w-0 flex-1 truncate text-xs text-fg-2 tabular-nums">
        {text}
        {!isNil(progress) && ` ${Math.round(progress)}%`}
      </span>
      <ToolCancelButton label="Cancel" onCancel={cancel} />
    </div>
  )
}
