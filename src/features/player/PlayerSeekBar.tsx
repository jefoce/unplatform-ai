'use client'

import { type ChangeEvent, type CSSProperties, type RefObject } from 'react'

import { useVideoTime } from './use-video-time'

const SEEK_CLASSES = [
  'h-4 w-full cursor-pointer appearance-none bg-transparent',
  '[&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--color-accent)_var(--progress),var(--color-track)_var(--progress))]',
  '[&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-fg [&::-webkit-slider-thumb]:[margin-top:-3px]',
  '[&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-[linear-gradient(to_right,var(--color-accent)_var(--progress),var(--color-track)_var(--progress))]',
  '[&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-fg',
].join(' ')

interface PlayerSeekBarProps {
  videoRef: RefObject<HTMLVideoElement | null>
  duration: number
  onSeek: (seconds: number) => void
}

/**
 * Seek slider, isolated so ticking time never re-renders the overlay.
 */
export function PlayerSeekBar(props: PlayerSeekBarProps) {
  const { videoRef, duration, onSeek } = props
  const time = useVideoTime(videoRef)
  const rawProgress = duration > 0 ? (time / duration) * 100 : 0
  const progress = Math.min(100, rawProgress)

  const handleSeek = (event: ChangeEvent<HTMLInputElement>) => {
    onSeek(Number(event.currentTarget.value))
  }

  return (
    <input
      type="range"
      aria-label="Seek"
      min={0}
      max={duration}
      step="any"
      value={Math.min(time, duration)}
      disabled={duration === 0 || Number.isNaN(duration)}
      onChange={handleSeek}
      style={{ '--progress': `${progress}%` } as CSSProperties}
      className={SEEK_CLASSES}
    />
  )
}
