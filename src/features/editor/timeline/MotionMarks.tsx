'use client'

import { range } from 'lodash-es'

import { pointFrames, pointLabels } from '@/core/editor/clip-points'
import type { EditorClip } from '@/core/editor/types'

import { MotionMark } from './MotionMark'

interface MotionMarksProps {
  clip: EditorClip
  fps: number
  perFrame: number
  isShown: boolean
}

/** One mark for every moment with points, of movement or any other setting. */
export function MotionMarks(props: MotionMarksProps) {
  const { clip, fps, perFrame, isShown } = props

  if (!isShown) {
    return null
  }

  const frames = pointFrames(clip)

  // The order never changes while a mark moves, so its place names it.
  return range(frames.length).map((place) => {
    const frame = frames[place] ?? 0

    return (
      <MotionMark
        key={place}
        index={place}
        title={pointLabels(clip, frame).join(', ')}
        left={frame * perFrame}
        timeSec={(clip.startFrame + frame) / fps}
        perFrame={perFrame}
      />
    )
  })
}
