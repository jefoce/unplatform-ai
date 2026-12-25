'use client'

import type { EditorClip } from '@/core/editor/types'

import { FadeHandle } from './FadeHandle'

interface ClipFadesProps {
  clip: EditorClip
  width: number
  height: number
  hasHandles: boolean
}

/** Dark corners for the fades, with round handles on the selected clip. */
export function ClipFades(props: ClipFadesProps) {
  const { clip, width, height, hasHandles } = props
  const perFrame = width / clip.durationFrames
  const fadeIn = clip.fadeInFrames * perFrame
  const fadeOut = clip.fadeOutFrames * perFrame

  return (
    <>
      <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden>
        <path d={`M0 0H${fadeIn}L0 ${height}Z`} className="fill-scrim" />
        <path d={`M${width} 0H${width - fadeOut}L${width} ${height}Z`} className="fill-scrim" />
      </svg>
      {hasHandles && (
        <>
          <FadeHandle clip={clip} side="in" left={fadeIn} perFrame={perFrame} />
          <FadeHandle clip={clip} side="out" left={width - fadeOut} perFrame={perFrame} />
        </>
      )}
    </>
  )
}
