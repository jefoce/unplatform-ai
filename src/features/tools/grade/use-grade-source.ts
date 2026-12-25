'use client'

import { type RefObject, useCallback, useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'

import { type FramePictures, framePicturesOf } from './grade-frame'

export interface GradeFrameState {
  pictures: FramePictures | null
  size: PixelSize | null
  time: number
  duration: number
  error: string | null
  onImageLoad: (image: HTMLImageElement) => void
  onVideoReady: (video: HTMLVideoElement) => void
  onMediaError: () => void
  onSeek: (time: number) => void
}

/**
 * A smaller step than one frame at any frame rate.
 */
const SEEK_EPSILON = 0.001

/**
 * Pixels of the picture or of the video frame on show, read once per frame.
 */
export function useGradeSource(videoRef: RefObject<HTMLVideoElement | null>): GradeFrameState {
  const [pictures, setPictures] = useState<FramePictures | null>(null)
  const [size, setSize] = useState<PixelSize | null>(null)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const read = useCallback((source: CanvasImageSource, next: PixelSize): void => {
    setSize(next)
    setPictures(framePicturesOf(source, next))
  }, [])

  const handleImageLoad = (image: HTMLImageElement): void => {
    read(image, { width: image.naturalWidth, height: image.naturalHeight })
  }

  const handleVideoReady = (video: HTMLVideoElement): void => {
    if (Number.isFinite(video.duration)) {
      setDuration(video.duration)
    }

    read(video, { width: video.videoWidth, height: video.videoHeight })
  }

  const handleMediaError = (): void => {
    setError('This file could not be opened for grading.')
  }

  const handleSeek = (next: number): void => {
    setTime(next)
  }

  useEffect(() => {
    const video = videoRef.current

    // A new seek while one runs would drop frames, so the last one waits for it.
    if (isNil(video) || video.seeking || Math.abs(video.currentTime - time) < SEEK_EPSILON) {
      return
    }

    video.currentTime = time
  }, [time, videoRef, pictures])

  return {
    pictures,
    size,
    time,
    duration,
    error,
    onImageLoad: handleImageLoad,
    onVideoReady: handleVideoReady,
    onMediaError: handleMediaError,
    onSeek: handleSeek,
  }
}
