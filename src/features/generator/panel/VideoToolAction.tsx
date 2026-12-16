'use client'

import { GenerateButton } from '@/features/generator/generate/GenerateButton'

interface VideoToolActionProps {
  priceUsd: number | null
  isDisabled: boolean
  onRun: () => void
}

/**
 * Generate action for the video tool panel. Reuses the model-mode button.
 */
export function VideoToolAction(props: VideoToolActionProps) {
  const { priceUsd, isDisabled } = props

  let disabledReason: string | undefined

  if (isDisabled) {
    disabledReason = 'Add an input to run this tool'
  }

  return (
    <div className="flex w-full items-center">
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
