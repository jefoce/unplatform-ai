'use client'

import { isNil, map, range, sortBy } from 'lodash-es'
import type { MouseEvent } from 'react'

import { lineGainAt } from '@/core/editor/gain'
import { type EditorClip, MAX_GAIN, type VolumePoint } from '@/core/editor/types'
import { addVolumePoint } from '@/core/editor/volume-edits'
import { cn } from '@/lib/cn'

import { changeSelected, editSelected } from '../editor-commands'
import { useEditorStore } from '../editor-store'
import { type GestureMove, useGesture } from '../use-gesture'
import { VolumePoints } from './VolumePoints'

interface ClipVolumeProps {
  clip: EditorClip
  width: number
  height: number
  isSelected: boolean
}

/** Straight pieces between two points. Enough for the eye to see a curve. */
const CURVE_STEPS = 16

/** Frames at which the line is drawn: both ends, every point, and the curve between two points. */
function volumeFrames(points: readonly VolumePoint[], length: number): number[] {
  const frames = map(sortBy(points, 'frame'), 'frame')

  const curve = frames.flatMap((frame, index) => {
    const next = frames[index + 1]

    if (isNil(next)) {
      return [frame]
    }

    return range(CURVE_STEPS).map((step) => {
      return frame + ((next - frame) * step) / CURVE_STEPS
    })
  })

  return [0, ...curve, length]
}

/** Volume line. 100% is the middle. Drag it, or double-click it to add a point. */
export function ClipVolume(props: ClipVolumeProps) {
  const { clip, width, height, isSelected } = props
  const { commit, cancelDrag } = useEditorStore.getState()
  const perFrame = width / clip.durationFrames

  const yOf = (gain: number): number => {
    const shown = Math.min(MAX_GAIN, gain * clip.volume)

    return height * (1 - shown / MAX_GAIN)
  }

  const handleMove = (move: GestureMove) => {
    changeSelected((current) => {
      const volume = current.volume - (move.dy / height) * MAX_GAIN

      return { ...current, volume: Math.min(Math.max(0, volume), MAX_GAIN) }
    })
  }

  const handlePointerDown = useGesture({
    onMove: handleMove,
    onEnd: commit,
    onCancel: cancelDrag,
  })

  const handleDoubleClick = (event: MouseEvent<SVGElement>) => {
    const left = event.currentTarget.ownerSVGElement?.getBoundingClientRect().left ?? 0
    const frame = (event.clientX - left) / perFrame

    event.stopPropagation()

    editSelected((current) => {
      return addVolumePoint(current, frame)
    })
  }

  const path = volumeFrames(clip.volumePoints, clip.durationFrames)
    .map((frame, index) => {
      const step = index === 0 ? 'M' : 'L'

      return `${step}${frame * perFrame} ${yOf(lineGainAt(clip.volumePoints, frame))}`
    })
    .join('')

  return (
    <>
      <svg className="pointer-events-none absolute inset-0 size-full" data-volume-line>
        <path
          d={path}
          className={cn('fill-none stroke-fg', !isSelected && 'opacity-40')}
          strokeWidth={1.5}
        />
        {isSelected && (
          <path
            d={path}
            onPointerDown={handlePointerDown}
            onDoubleClick={handleDoubleClick}
            className="pointer-events-auto cursor-ns-resize touch-none fill-none stroke-transparent"
            strokeWidth={12}
          />
        )}
      </svg>
      {isSelected && (
        <VolumePoints points={clip.volumePoints} yOf={yOf} perFrame={perFrame} height={height} />
      )}
    </>
  )
}
