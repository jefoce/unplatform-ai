import type { ProgressView } from '@/core/progress'

import { ProgressRing, type ProgressTone } from './ProgressRing'
import { Spinner, type SpinnerTone } from './Spinner'

interface ProgressMarkProps {
  view: ProgressView
  size: number
  label?: string
  ringTone?: ProgressTone
  spinnerTone?: SpinnerTone
  spinnerClassName?: string
}

/**
 * One ring for a real percent, one plain spinner otherwise.
 */
export function ProgressMark(props: ProgressMarkProps) {
  const { view, size, label, ringTone = 'accent', spinnerTone = 'accent', spinnerClassName } = props

  if (view.kind === 'ring') {
    return <ProgressRing value={view.value} size={size} tone={ringTone} label={label} />
  }

  return <Spinner size={size} tone={spinnerTone} className={spinnerClassName} />
}
