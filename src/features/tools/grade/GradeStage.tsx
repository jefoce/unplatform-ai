'use client'

import { isNil } from 'lodash-es'
import type { ReactNode, RefObject } from 'react'

import { ViewerStage } from '@/features/preview/ViewerStage'
import { cn } from '@/lib/cn'
import { MediaBox } from '@/ui/MediaBox'
import type { StageBackdrop } from '@/ui/MediaStage'
import { ZoomLayer } from '@/ui/ZoomLayer'

import { STAGE_LAYER_CLASSES } from './grade-stage-classes'
import { GradeScrubber } from './GradeScrubber'
import { GradeStageMedia } from './GradeStageMedia'
import type { GradeFrameState } from './use-grade-source'
import type { GradeTarget } from './use-grade-target'

interface GradeStageProps {
  target: GradeTarget
  backdrop: StageBackdrop
  frame: GradeFrameState
  canvasRef: RefObject<HTMLCanvasElement | null>
  videoRef: RefObject<HTMLVideoElement | null>
  isPainted: boolean
  isComparing: boolean
}

const WIDE_ASPECT = 16 / 9

/**
 * The viewer stage with the original below and the graded picture on top.
 * Compare hides the top one.
 */
export function GradeStage(props: GradeStageProps) {
  const { target, backdrop, frame, canvasRef, videoRef, isPainted, isComparing } = props
  const isGradedHidden = isComparing || !isPainted
  let aspect = WIDE_ASPECT

  if (!isNil(frame.size)) {
    aspect = frame.size.width / frame.size.height
  }

  const media: ReactNode = (
    <MediaBox aspect={aspect} isContentHidden={isNil(frame.size)}>
      <GradeStageMedia target={target} frame={frame} videoRef={videoRef} />
      <canvas
        ref={canvasRef}
        data-grade-canvas
        data-grade-painted={isPainted}
        className={cn(STAGE_LAYER_CLASSES, isGradedHidden && 'invisible')}
      />
    </MediaBox>
  )

  return (
    <ViewerStage backdrop={backdrop}>
      {target.isVideo && media}
      {!target.isVideo && (
        <ZoomLayer resetKey={target.src} aspect={aspect}>
          {media}
        </ZoomLayer>
      )}
      {target.isVideo && isNil(frame.error) && (
        <GradeScrubber time={frame.time} duration={frame.duration} onSeek={frame.onSeek} />
      )}
      {!isNil(frame.error) && (
        <p className="absolute inset-0 flex items-center justify-center text-sm text-fg-2">
          {frame.error}
        </p>
      )}
    </ViewerStage>
  )
}
