'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { EditorClip } from '@/core/editor/types'
import { fetchEditorSource } from '@/lib/api/editor'

import { drawClipArt } from './draw-clip-art'
import { useClipPicture } from './use-clip-picture'

interface ClipArtProps {
  clip: EditorClip
  fps: number
  width: number
  height: number
}

/** Browsers refuse larger canvases, and nobody sees more than a screen of it. */
const MAX_WIDTH = 8000

/** Filmstrip and waveform of a clip. */
export function ClipArt(props: ClipArtProps) {
  const { clip, fps, width, height } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const picture = useClipPicture(clip)
  // Titles have no source. SWR skips an empty key.
  const { data: info } = useSWR(clip.sourceRef, fetchEditorSource)

  const { kind, sourceInSec, speed, durationFrames, hasAudio } = clip

  useEffect(() => {
    const canvas = canvasRef.current

    if (isNil(canvas)) {
      return
    }

    let peaks: number[] = []

    // Detached sound has a clip of its own.
    if (hasAudio) {
      peaks = info?.peaks ?? []
    }

    drawClipArt({
      canvas,
      size: { width: Math.min(MAX_WIDTH, Math.max(1, Math.round(width))), height },
      kind,
      picture,
      peaks,
      sourceDurationSec: info?.durationSec ?? 0,
      fromSec: sourceInSec,
      lengthSec: (durationFrames / fps) * speed,
    })
  }, [width, height, kind, picture, info, sourceInSec, speed, durationFrames, hasAudio, fps])

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 size-full" />
}
