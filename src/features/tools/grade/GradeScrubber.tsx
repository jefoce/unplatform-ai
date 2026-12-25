'use client'

import { formatClock } from '@/lib/format'
import { Slider } from '@/ui/Slider'

interface GradeScrubberProps {
  time: number
  duration: number
  onSeek: (time: number) => void
}

const SCRUB_STEP_SEC = 0.04

/**
 * Picks the frame of a clip the sliders are judged on.
 */
export function GradeScrubber(props: GradeScrubberProps) {
  const { time, duration } = props

  return (
    <div className="absolute inset-x-6 bottom-3 z-10 mx-auto flex h-9 max-w-120 items-center gap-3 rounded-full glass px-4">
      <Slider
        value={time}
        min={0}
        max={Math.max(SCRUB_STEP_SEC, duration - SCRUB_STEP_SEC)}
        step={SCRUB_STEP_SEC}
        ariaLabel="Frame"
        tone="glass"
        onValueChange={props.onSeek}
      />
      <span className="shrink-0 text-xs text-fg-2 tabular-nums">
        {formatClock(time)} / {formatClock(duration)}
      </span>
    </div>
  )
}
