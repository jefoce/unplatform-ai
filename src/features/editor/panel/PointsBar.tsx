'use client'

import { isEmpty, isNil } from 'lodash-es'
import { ChevronLeft, ChevronRight, Diamond } from 'lucide-react'

import { clearPoints, pointFrames, pointLabels, pointNear } from '@/core/editor/clip-points'
import type { EditorClip } from '@/core/editor/types'
import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'

import { editSelected } from '../editor-commands'
import { useProjectFps } from '../editor-store'
import { seekTo } from '../playback-store'
import { ToolButton } from '../ToolButton'
import { useClipFrame } from '../use-playhead-frame'

interface PointsBarProps {
  clip: EditorClip
}

/** Steps through the points of a clip. Hidden while nothing moves. */
export function PointsBar(props: PointsBarProps) {
  const { clip } = props
  const fps = useProjectFps()
  const frame = useClipFrame(clip, fps)
  const frames = pointFrames(clip)
  const previous = pointNear(clip, { frame, step: -1 })
  const next = pointNear(clip, { frame, step: 1 })
  const here = pointLabels(clip, frame)
  let text = `${frames.length} moments with points`

  if (isEmpty(frames)) {
    return null
  }

  if (!isEmpty(here)) {
    text = here.join(', ')
  }

  const goTo = (target: number | null) => {
    if (!isNil(target)) {
      // A little inside the frame, so rounding never lands on the one before.
      seekTo((clip.startFrame + target + 0.01) / fps)
    }
  }

  const handlePrevious = () => {
    goTo(previous)
  }

  const handleNext = () => {
    goTo(next)
  }

  const handleClear = () => {
    editSelected((current) => {
      return clearPoints(current, frame)
    })
  }

  return (
    <div
      data-points-bar
      className="sticky top-0 z-10 flex h-9 items-center gap-1 border-b border-line bg-surface-2 px-2"
    >
      <ToolButton
        label="Previous point"
        icon={ChevronLeft}
        isDisabled={isNil(previous)}
        onClick={handlePrevious}
      />
      <Diamond
        size={11}
        className={cn('text-fg-3', !isEmpty(here) && 'fill-current text-accent')}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate text-xs text-fg-2" title={text}>
        {text}
      </span>
      <Button size="sm" variant="ghost" onClick={handleClear}>
        Clear
      </Button>
      <ToolButton
        label="Next point"
        icon={ChevronRight}
        isDisabled={isNil(next)}
        onClick={handleNext}
      />
    </div>
  )
}
