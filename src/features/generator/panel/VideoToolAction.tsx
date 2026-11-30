'use client'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { GenerateButton } from '@/features/generator/generate/GenerateButton'
import { useToolRunState } from '@/features/generator/generate/use-tool-run-state'
import { toolProgressLabel } from '@/features/image-generator/tool-progress-label'

interface VideoToolActionProps {
  toolKind: ToolKind
  recordId: string | null
  isDisabled: boolean
  onRun: () => void
}

/**
 * Generate action for the video tool panel. Reuses the model-mode button.
 */
export function VideoToolAction(props: VideoToolActionProps) {
  const { toolKind, recordId, isDisabled } = props
  const label = TOOL_CATALOG[toolKind].verb

  const run = useToolRunState({
    toolKind,
    recordId,
    label,
    progressLabel: toolProgressLabel(toolKind),
  })

  let disabledReason: string | undefined

  if (isDisabled) {
    disabledReason = 'Add an input to run this tool'
  }

  return (
    <GenerateButton
      variant="panel"
      demo={{
        kind: 'video',
        tool: {
          label,
          activityText: run.text,
          isRunning: run.isRunning,
          cancel: run.cancel,
        },
      }}
      onGenerate={props.onRun}
      isGenerating={run.isRunning}
      isPriceLoading={false}
      disabled={isDisabled}
      error={disabledReason}
      price={null}
      isPriceVisible={false}
    />
  )
}
