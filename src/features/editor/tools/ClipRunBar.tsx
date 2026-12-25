'use client'

import { isNil } from 'lodash-es'

import { useClipRun } from './use-clip-run'

interface ClipRunBarProps {
  clipId: string
}

/** Progress of a tool, on top of its clip in the timeline. */
export function ClipRunBar(props: ClipRunBarProps) {
  const run = useClipRun(props.clipId)

  if (isNil(run)) {
    return null
  }

  const width = `${run.progress ?? 0}%`

  return (
    <div
      data-clip-run
      className="pointer-events-none absolute inset-0 flex items-center justify-center bg-scrim/60"
    >
      <span className="truncate px-1.5 text-3xs font-semibold text-fg">{run.text}</span>
      <span className="absolute bottom-0 left-0 h-1 bg-accent" style={{ width }} />
    </div>
  )
}
