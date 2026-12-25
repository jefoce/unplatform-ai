'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import { motionAt } from '@/core/editor/motion'
import { contentLayout } from '@/core/editor/picture'
import { isClipActive } from '@/core/editor/timeline-math'
import type { EditorProject } from '@/core/editor/types'

import { useSelectedClip } from './editor-store'
import { usePlaybackStore } from './playback-store'
import { useStageDrag } from './use-stage-drag'

interface StageSelectionProps {
  project: EditorProject
}

const CORNERS = [
  { id: 'nw', x: 0, y: 0, cursor: 'cursor-nwse-resize' },
  { id: 'ne', x: 1, y: 0, cursor: 'cursor-nesw-resize' },
  { id: 'sw', x: 0, y: 1, cursor: 'cursor-nesw-resize' },
  { id: 'se', x: 1, y: 1, cursor: 'cursor-nwse-resize' },
] as const

/** Accent frame with white corner handles, the same as a mask area. */
export function StageSelection(props: StageSelectionProps) {
  const { project } = props
  const layerRef = useRef<HTMLDivElement>(null)
  const clip = useSelectedClip()

  const isShown = usePlaybackStore((state) => {
    if (isNil(clip) || clip.kind === 'audio' || state.isPlaying) {
      return false
    }

    return isClipActive(clip, Math.floor(state.timeSec * project.fps + 0.001))
  })

  const frame = usePlaybackStore((state) => {
    return Math.round(state.timeSec * project.fps) - (clip?.startFrame ?? 0)
  })

  const { handleMove, handleResize, guides } = useStageDrag(layerRef, frame)

  if (isNil(clip) || !isShown) {
    return <div ref={layerRef} className="pointer-events-none absolute inset-0" />
  }

  const { box } = clip
  const canvas = project.size

  const source = clip.sourceSize ?? {
    width: box.width * canvas.width,
    height: box.height * canvas.height,
  }

  const { size } = contentLayout(clip, { canvas, source })
  const pose = motionAt(clip, frame)
  const width = (size.width / canvas.width) * pose.zoom
  const height = (size.height / canvas.height) * pose.zoom

  return (
    <div ref={layerRef} className="absolute inset-0">
      {guides.isCenterX && <div className="absolute inset-y-0 left-1/2 w-px bg-accent" />}
      {guides.isCenterY && <div className="absolute inset-x-0 top-1/2 h-px bg-accent" />}
      <div
        data-stage-selection
        onPointerDown={handleMove}
        className="absolute cursor-move touch-none border-2 border-accent ui-pop"
        style={{
          left: `${(box.x + pose.x + (box.width - width) / 2) * 100}%`,
          top: `${(box.y + pose.y + (box.height - height) / 2) * 100}%`,
          width: `${width * 100}%`,
          height: `${height * 100}%`,
          rotate: `${pose.turn}deg`,
        }}
      >
        {CORNERS.map((corner) => {
          return (
            <span
              key={corner.id}
              data-handle={corner.id}
              onPointerDown={handleResize}
              className={`absolute size-2.5 -translate-1/2 border border-accent bg-fg ${corner.cursor}`}
              style={{ left: `${corner.x * 100}%`, top: `${corner.y * 100}%` }}
            />
          )
        })}
      </div>
    </div>
  )
}
