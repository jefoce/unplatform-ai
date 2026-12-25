'use client'

import type { RefObject, SyntheticEvent } from 'react'

import { STAGE_LAYER_CLASSES } from './grade-stage-classes'
import type { GradeFrameState } from './use-grade-source'
import type { GradeTarget } from './use-grade-target'

interface GradeStageMediaProps {
  target: GradeTarget
  frame: GradeFrameState
  videoRef: RefObject<HTMLVideoElement | null>
}

/**
 * The untouched picture or clip. The editor reads its pixels from here.
 */
export function GradeStageMedia(props: GradeStageMediaProps) {
  const { target, frame, videoRef } = props

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>): void => {
    frame.onImageLoad(event.currentTarget)
  }

  const handleVideoReady = (event: SyntheticEvent<HTMLVideoElement>): void => {
    frame.onVideoReady(event.currentTarget)
  }

  if (target.isVideo) {
    return (
      <video
        ref={videoRef}
        src={target.src}
        muted
        playsInline
        preload="auto"
        onLoadedData={handleVideoReady}
        onSeeked={handleVideoReady}
        onError={frame.onMediaError}
        className={STAGE_LAYER_CLASSES}
      />
    )
  }

  return (
    <img
      src={target.src}
      alt=""
      draggable={false}
      onLoad={handleImageLoad}
      onError={frame.onMediaError}
      className={STAGE_LAYER_CLASSES}
    />
  )
}
