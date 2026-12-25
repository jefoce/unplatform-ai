'use client'

import { usePreviewMemory } from '../preview/preview-memory-store'

interface MemoryBarProps {
  fps: number
  zoom: number
}

/** Thin line under the ruler where the preview is ready in memory. */
export function MemoryBar(props: MemoryBarProps) {
  const { fps, zoom } = props

  const ready = usePreviewMemory((state) => {
    return state.ready
  })

  return ready.map(({ clip }) => {
    return (
      <span
        key={clip.id}
        data-memory-piece
        className="pointer-events-none absolute bottom-0 h-0.5 bg-accent/70"
        style={{
          left: (clip.startFrame / fps) * zoom,
          width: (clip.durationFrames / fps) * zoom,
        }}
      />
    )
  })
}
