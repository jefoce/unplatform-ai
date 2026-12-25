'use client'

import { type ComponentProps, type MouseEvent, type RefObject, useEffect, useRef } from 'react'
import { isEmpty } from 'lodash-es'

import { AUTOPLAY_DELAY_MS } from '@/core/constants'
import { cn } from '@/lib/cn'

import { LazyVideoPlayer } from './LazyVideoPlayer'
import { LazyVideoPoster } from './LazyVideoPoster'
import { cancelPlayback, playVideo, requestPlayback, useWantsPlayback } from './playback-gate'
import { useHoverPlay } from './use-hover-play'
import { type SeekKeys, usePlayerInput } from './use-player-input'
import { usePlayerSlot } from './use-player-slot'
import { useSlotLifecycle } from './use-slot-lifecycle'
import { useStagePlayer } from './use-stage-player'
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

  /**
   * Acquires the slot on mount so the first frame loads.
   * Never starts playback.
   */
  autoLoad?: boolean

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

interface UseAutoLoadParams {
  id: string
  isEnabled: boolean
  acquire: (id: string) => void
}

/**
 * Acquires the slot after a short stay so the first frame loads.
 * It never starts playback.
 */
function useAutoLoad(params: UseAutoLoadParams): void {
  const { id, isEnabled, acquire } = params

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
}

interface UsePlaybackIntentParams {
  id: string
  isSlotActive: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  acquire: (id: string) => void
}

/**
 * Plays a mounted video only after the user asked for it.
 * Clears the ask on unmount so reopening starts paused.
 */
function usePlaybackIntent(
  params: UsePlaybackIntentParams,
): (event: MouseEvent<HTMLButtonElement>) => void {
  const { id, isSlotActive, videoRef, acquire } = params
  const isPlaybackWanted = useWantsPlayback(id)

  useEffect(() => {
    if (!isSlotActive || !isPlaybackWanted) {
      return
    }

    playVideo(videoRef.current)
  }, [isSlotActive, isPlaybackWanted, videoRef])

  useEffect(() => {
    return () => {
      cancelPlayback(id)
    }
  }, [id])

  return (event) => {
    event.stopPropagation()
    requestPlayback(id)
    acquire(id)
  }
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
    autoLoad: isAutoLoadProp,
    interactive: isInteractive = true,
    isSuspended: isSuspendedProp,
  } = props

  const { posterFit, videoFit } = resolveFits(fits)
  const isSuspended = isSuspendedProp === true
  const isAutoLoad = playbackEnabled(isAutoLoadProp, isSuspended)
  const isHoverPlay = playbackEnabled(isHoverPlayProp, isSuspended)
  const isInputEnabled = playbackEnabled(isInteractive, isSuspended)
  const { acquire, release, isActive } = usePlayerSlot()
  const isSlotActive = isActive(id)
  const rootRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const video = useVideoState({ id, videoRef, rootRef, active: isSlotActive, src })
  const inputHandlers = usePlayerInput({ isActive: isSlotActive, video, seekKeys })

  useAutoLoad({ id, isEnabled: isAutoLoad, acquire })

  const handlePlay = usePlaybackIntent({ id, isSlotActive, videoRef, acquire })

  useStagePlayer({ id, videoRef, acquire })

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

  const shouldShowControls = isInputEnabled && !isHoverPlay
  const rootHandlers = shouldShowControls ? inputHandlers : NO_HANDLERS

  return (
    <div
      ref={rootRef}
      data-player-root=""
      tabIndex={tabIndexFor(isInputEnabled)}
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
