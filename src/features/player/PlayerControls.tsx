'use client'

import { type MouseEvent, type RefObject, useEffect, useRef } from 'react'
import { Maximize, Minimize, Pause, Play, Volume2, VolumeX } from 'lucide-react'

import { cn } from '@/lib/cn'
import { usePixelSnap } from '@/lib/use-pixel-snap'

import { recordOverlayCommit } from './overlay-commits'
import { PlayerClock } from './PlayerClock'
import { PlayerSeekBar } from './PlayerSeekBar'
import type { VideoApi } from './use-video-state'

const CONTROL_BUTTON_CLASSES =
  'inline-flex h-8 w-8 items-center justify-center rounded-control text-fg transition-colors hover:bg-hover-strong'

const HOVER_REVEAL_CLASSES =
  'pointer-events-none opacity-0 group-hover/player:pointer-events-auto group-hover/player:opacity-100 group-has-[:focus-visible]/player:pointer-events-auto group-has-[:focus-visible]/player:opacity-100 has-focus-visible:pointer-events-auto has-focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100'

interface PlayerControlsProps {
  video: VideoApi
  videoRef: RefObject<HTMLVideoElement | null>
}

function handleStopPropagation(event: MouseEvent<HTMLDivElement>): void {
  event.stopPropagation()
}

/**
 * Bottom bar with seek, play, mute, clock and fullscreen.
 * Hides while playing until hover.
 */
export function PlayerControls(props: PlayerControlsProps) {
  const { video, videoRef } = props
  const barRef = useRef<HTMLDivElement>(null)

  usePixelSnap(barRef)

  const {
    paused: isPaused,
    muted: isMuted,
    duration,
    fullscreen: isFullscreen,
    togglePlay,
    toggleMute,
    seek,
    toggleFullscreen,
  } = video

  useEffect(() => {
    recordOverlayCommit()
  })

  const PlayIcon = isPaused ? Play : Pause
  const MuteIcon = isMuted ? VolumeX : Volume2
  const FullscreenIcon = isFullscreen ? Minimize : Maximize
  const playLabel = isPaused ? 'Play' : 'Pause'
  const muteLabel = isMuted ? 'Unmute' : 'Mute'
  const fullscreenLabel = isFullscreen ? 'Exit fullscreen' : 'Fullscreen'

  return (
    <div
      ref={barRef}
      onClick={handleStopPropagation}
      className={cn(
        'absolute inset-x-0 bottom-0 z-20 flex h-22 flex-col justify-end gap-2 bg-linear-to-t from-stage/80 via-scrim/40 to-transparent px-3 pb-3 transition-opacity duration-150 will-change-transform',
        !isPaused && HOVER_REVEAL_CLASSES,
      )}
    >
      <PlayerSeekBar videoRef={videoRef} duration={duration} onSeek={seek} />
      <div className="flex items-center gap-1.5 text-xs text-fg/80">
        <button
          type="button"
          aria-label={playLabel}
          onClick={togglePlay}
          className={CONTROL_BUTTON_CLASSES}
        >
          <PlayIcon size={16} className="fill-current" aria-hidden />
        </button>
        <button
          type="button"
          aria-label={muteLabel}
          onClick={toggleMute}
          className={CONTROL_BUTTON_CLASSES}
        >
          <MuteIcon size={16} aria-hidden />
        </button>
        <PlayerClock videoRef={videoRef} duration={duration} />
        <button
          type="button"
          aria-label={fullscreenLabel}
          onClick={toggleFullscreen}
          className={cn(CONTROL_BUTTON_CLASSES, 'ml-auto')}
        >
          <FullscreenIcon size={16} aria-hidden />
        </button>
      </div>
    </div>
  )
}
