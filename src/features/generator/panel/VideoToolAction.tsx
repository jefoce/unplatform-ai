'use client'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { GenerateButton } from '@/features/generator/generate/GenerateButton'
import { useToolRunState } from '@/features/generator/generate/use-tool-run-state'
import { ToolRunFailure } from '@/features/shared/ToolRunFailure'

interface VideoToolActionProps {
  toolKind: ToolKind
  recordId: string | null
  priceUsd: number | null
  isDisabled: boolean
  onRun: () => void
}

/**
 * Generate action for the video tool panel. Reuses the model-mode button.
 */
export function VideoToolAction(props: VideoToolActionProps) {
  const { toolKind, recordId, priceUsd, isDisabled } = props
  const label = TOOL_CATALOG[toolKind].verb

  const run = useToolRunState({ toolKind, recordId, label })

  let disabledReason: string | undefined

  if (isDisabled) {
    disabledReason = 'Add an input to run this tool'
  }

  return (
    <div className="flex items-center gap-2">
      <ToolRunFailure message={run.message} className="ml-0 shrink-0" />

      <div className="min-w-0 flex-1">
        <GenerateButton
          variant="panel"
          demo={{ kind: 'video', tool: true }}
          onGenerate={props.onRun}
          isGenerating={false}
          isPriceLoading={false}
          disabled={isDisabled}
          error={disabledReason}
          price={priceUsd}
        />
      </div>
    </div>
  )
}
