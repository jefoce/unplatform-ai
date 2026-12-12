import { isNil } from 'lodash-es'

import type { ModelInstallState } from '@/core/models/model-types'
import { cn } from '@/lib/cn'

const STATE_TEXT: Record<ModelInstallState, string> = {
  absent: 'Not installed',
  downloading: 'Downloading',
  verifying: 'Verifying',
  installed: 'Installed',
  outdated: 'Update available',
  failed: 'Failed',
}

interface ModelStateLabelProps {
  state: ModelInstallState
  downloadingText?: string
  className?: string
}

/**
 * Install state wording shared by the tools picker and the model row.
 */
export function ModelStateLabel(props: ModelStateLabelProps) {
  const { state, downloadingText, className } = props

  let text = STATE_TEXT[state]

  if (state === 'downloading' && !isNil(downloadingText)) {
    text = downloadingText
  }

  return (
    <span data-model-state-label="" className={cn('shrink-0 text-xxs text-fg-2', className)}>
      {text}
    </span>
  )
}
