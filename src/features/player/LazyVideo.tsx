'use client'

import { type ComponentProps, type MouseEvent, type RefObject, useEffect, useRef } from 'react'
import { isEmpty } from 'lodash-es'

import { AUTOPLAY_DELAY_MS } from '@/core/constants'
import { cn } from '@/lib/cn'

import { LazyVideoPlayer } from './LazyVideoPlayer'
import { LazyVideoPoster } from './LazyVideoPoster'
import { useHoverPlay } from './use-hover-play'
import { type SeekKeys, usePlayerInput } from './use-player-input'
import { usePlayerSlot } from './use-player-slot'
import { useSlotLifecycle } from './use-slot-lifecycle'
import { useSuspendedVideo } from './use-suspended-video'
import { useVideoState } from './use-video-state'

interface LazyVideoFits {
  poster?: 'cover' | 'contain'
  video?: 'cover' | 'contain'
}

interface LazyVideoFitValues {
  posterFit: 'cover' | 'contain'
  videoFit: 'cover' | 'contain'
}

export interface LazyVideoProps {
  id: string
  src: string
  poster?: string
  aspect?: string
  className?: string
  alt?: string
  fits?: LazyVideoFits
  hoverPlay?: boolean
  seekKeys?: SeekKeys

  /** Acquires the slot on mount and starts playback. */
  autoPlay?: boolean

  /**
   * False hides controls and releases the slot: selection mode owns the click.
   */
  interactive?: boolean

  /**
   * Run overlay on top: pause, stop audio and paint nothing.
   */
  isSuspended?: boolean
}

const NO_HANDLERS: ComponentProps<'div'> = {}

type Visibility = 'visible' | 'hidden' | 'collapse'

function playbackEnabled(isOn: boolean | undefined, isSuspended: boolean): boolean {
  return Boolean(isOn) && !isSuspended
}

function resolveFits(fits: LazyVideoFits | undefined): LazyVideoFitValues {
  return {
    posterFit: fits?.poster ?? 'contain',
    videoFit: fits?.video ?? 'contain',
  }
}

function suspendedVisibility(isSuspended: boolean): Visibility | undefined {
  if (!isSuspended) {
    return undefined
  }

  return 'hidden'
}

function fitClass(videoFit: 'cover' | 'contain', isFullscreen: boolean): string {
  if (isFullscreen || videoFit !== 'cover') {
    return 'object-contain'
  }

  return 'object-cover'
}

function tabIndexFor(isInteractive: boolean): number {
  if (isInteractive) {
    return 0
  }

  return -1
}

interface UseAutoPlayParams {
  id: string
  isEnabled: boolean
  isSlotActive: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  acquire: (id: string) => void
}

/** Acquires the slot after a short stay and starts playback once the video exists. */
function useAutoPlay(params: UseAutoPlayParams): void {
  const { id, isEnabled, isSlotActive, videoRef, acquire } = params

  useEffect(() => {
    if (!isEnabled) {
      return
    }

    const timer = setTimeout(() => {
      acquire(id)
    }, AUTOPLAY_DELAY_MS)

    return () => {
      clearTimeout(timer)
    }
  }, [acquire, id, isEnabled])

  useEffect(() => {
    if (!isEnabled || !isSlotActive) {
      return
    }

    void videoRef.current?.play().catch(() => {})
  }, [isEnabled, isSlotActive, videoRef])
}

/**
 * Poster-only until the user plays it and the slot is active.
 * Only two videos stay loaded across the app. Hover mode keeps the slot on leave.
 */
export function LazyVideo(props: LazyVideoProps) {
  const {
    id,
    src,
    poster,
    aspect,
    className,
    alt,
    fits,
    hoverPlay: isHoverPlayProp = false,
    seekKeys,
    autoPlay: isAutoPlayProp,
    interactive: isInteractiveProp = true,
    isSuspended: isSuspendedProp,
  } = props

  const { posterFit, videoFit } = resolveFits(fits)
  const isSuspended = isSuspendedProp === true
  const isAutoPlay = playbackEnabled(isAutoPlayProp, isSuspended)
  const isHoverPlay = playbackEnabled(isHoverPlayProp, isSuspended)
  const isInteractive = playbackEnabled(isInteractiveProp, isSuspended)
  const { acquire, release, isActive } = usePlayerSlot()
  const isSlotActive = isActive(id)
  const rootRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const video = useVideoState({ videoRef, rootRef, active: isSlotActive, src })
  const inputHandlers = usePlayerInput({ isActive: isSlotActive, video, seekKeys })

  useAutoPlay({ id, isEnabled: isAutoPlay, isSlotActive, videoRef, acquire })

  const hoverHandlers = useHoverPlay({
    id,
    src,
    isActive: isSlotActive,
    isEnabled: isHoverPlay,
    videoRef,
    acquire,
  })

  useSlotLifecycle({ id, rootRef, videoRef, isSlotActive, isInteractive, release })
  useSuspendedVideo({ isSlotActive, isSuspended, videoRef })

  const handlePlay = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    acquire(id)
  }

  const shouldShowControls = isInteractive && !isHoverPlay
  const rootHandlers = shouldShowControls ? inputHandlers : NO_HANDLERS

  return (
    <div
      ref={rootRef}
      tabIndex={tabIndexFor(isInteractive)}
      {...rootHandlers}
      {...hoverHandlers}
      style={{ aspectRatio: aspect, visibility: suspendedVisibility(isSuspended) }}
      className={cn(
        'group/player relative overflow-hidden rounded-[inherit] bg-stage outline-none',
        isEmpty(aspect) && 'h-full',
        className,
      )}
    >
      {isSlotActive && (
        <LazyVideoPlayer
          videoRef={videoRef}
          video={video}
          src={src}
          poster={poster}
          posterFit={posterFit}
          isHoverPlay={isHoverPlay}
          fit={fitClass(videoFit, video.fullscreen)}
          showControls={shouldShowControls}
        />
      )}
      {!isSlotActive && (
        <LazyVideoPoster
          poster={poster}
          alt={alt}
          posterFit={posterFit}
          showPlay={shouldShowControls}
          onPlay={handlePlay}
        />
      )}
    </div>
  )
}
