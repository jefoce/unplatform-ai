import type { ProgressView } from '@/core/progress'
import { ProgressMark } from '@/ui/ProgressMark'

import type { JobGroup } from './job-types'

interface JobProgressMarkProps {
  isActive: boolean
  group: JobGroup
  view: ProgressView
  label: string
}

/**
 * Queue spinner or ring for a live job, nothing for a stopped run.
 */
export function JobProgressMark(props: JobProgressMarkProps) {
  const { isActive, group, view, label } = props

  if (!isActive) {
    return null
  }

  const ringTone = group === 'running' ? 'accent' : 'gray'
  const spinnerTone = group === 'running' ? 'accent' : 'muted'

  return (
    <span className="flex shrink-0 items-center gap-1 text-xxs text-fg-3 tabular-nums">
      <ProgressMark
        view={view}
        size={16}
        label={label}
        ringTone={ringTone}
        spinnerTone={spinnerTone}
      />
      {view.kind === 'ring' && <span>{Math.round(view.value)}%</span>}
    </span>
  )
}
