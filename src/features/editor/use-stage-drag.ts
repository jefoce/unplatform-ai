'use client'

import { type RefObject, useRef, useState } from 'react'
import { clamp, isNil } from 'lodash-es'

import { changePose, isAnimated, motionAt } from '@/core/editor/motion'
import {
  NO_LINES,
  shownBounds,
  type SnapFrame,
  snapMove,
  snapScale,
  stageLines,
} from '@/core/editor/stage-snap'
import type { ClipBox, EditorClip } from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'

import { changeSelected } from './editor-commands'
import { useEditorStore } from './editor-store'
import { stageReach } from './stage-reach'
import { useGesture } from './use-gesture'

const MIN_SCALE = 0.05
const MAX_BOX = 4

/** Part of the canvas a picture must still touch. */
const REACH = 0.02

/** A corner of the picture always stays on the canvas, so it can be grabbed again. */
function keepInReach(box: ClipBox): ClipBox {
  return {
    ...box,
    x: clamp(box.x, REACH - box.width, 1 - REACH),
    y: clamp(box.y, REACH - box.height, 1 - REACH),
  }
}

/** Scales a box around its middle. */
function scaledBox(box: ClipBox, wanted: number): ClipBox {
  const limit = MAX_BOX / Math.max(box.width, box.height)
  const scale = Math.min(Math.max(wanted, MIN_SCALE), limit)
  const width = box.width * scale
  const height = box.height * scale

  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  }
}

/** Distance of the pointer from the middle of the frame, when a corner drag starts and now. */
interface CornerStart {
  centerX: number
  centerY: number
  distance: number
}

interface SnapFrameParams {
  clip: EditorClip

  /** Clip frame shown. */
  frame: number
  layer: PixelSize
}

/** Lines and distances for a clip as it was when the drag began. Null while the magnet is off. */
function snapFrameOf(params: SnapFrameParams): SnapFrame | null {
  const { clip, frame, layer } = params
  const { project } = useEditorStore.getState()
  const reach = stageReach(layer)

  if (isNil(project) || isNil(reach)) {
    return null
  }

  const at = { clip, frame }

  return { bounds: shownBounds(project, at), lines: stageLines(project, at), reach }
}

/**
 * Moves and scales the selected picture on the stage. With movement points it changes the pose
 * at the playhead, not the whole clip. `frame` is the clip frame shown.
 */
export function useStageDrag(layerRef: RefObject<HTMLDivElement | null>, frame: number) {
  const [guides, setGuides] = useState(NO_LINES)
  const corner = useRef<CornerStart | null>(null)
  const { commit, cancelDrag } = useEditorStore.getState()

  const finish = () => {
    setGuides(NO_LINES)
    commit()
  }

  const cancel = () => {
    setGuides(NO_LINES)
    cancelDrag()
  }

  const handleMove = useGesture({
    onMove: ({ dx, dy }) => {
      const layer = layerRef.current?.getBoundingClientRect()

      if (isNil(layer)) {
        return
      }

      changeSelected((clip) => {
        const snap = snapFrameOf({ clip, frame, layer })
        const way = { x: dx / layer.width, y: dy / layer.height }

        if (!isNil(snap)) {
          const { bounds } = snap
          const moved = { ...bounds, x: bounds.x + way.x, y: bounds.y + way.y }
          const snapped = snapMove({ ...snap, bounds: moved })

          way.x += snapped.dx
          way.y += snapped.dy
          setGuides(snapped.guides)
        }

        if (isAnimated(clip)) {
          const pose = motionAt(clip, frame)

          return changePose(clip, { frame, change: { x: pose.x + way.x, y: pose.y + way.y } })
        }

        const { box } = clip

        return { ...clip, box: keepInReach({ ...box, x: box.x + way.x, y: box.y + way.y }) }
      })
    },
    onEnd: finish,
    onCancel: cancel,
  })

  const startResize = useGesture({
    onMove: ({ event }) => {
      const start = corner.current
      const layer = layerRef.current?.getBoundingClientRect()

      if (isNil(start) || isNil(layer)) {
        return
      }

      const distance = Math.hypot(event.clientX - start.centerX, event.clientY - start.centerY)

      changeSelected((clip) => {
        const snap = snapFrameOf({ clip, frame, layer })
        let scale = distance / start.distance

        if (!isNil(snap)) {
          const snapped = snapScale(snap, scale)

          scale = snapped.scale
          setGuides(snapped.guides)
        }

        if (isAnimated(clip)) {
          const zoom = motionAt(clip, frame).zoom * scale

          return changePose(clip, { frame, change: { zoom } })
        }

        return { ...clip, box: keepInReach(scaledBox(clip.box, scale)) }
      })
    },
    onEnd: finish,
    onCancel: cancel,
  })

  const handleResize = (event: React.PointerEvent<HTMLElement>) => {
    const frame = event.currentTarget.parentElement?.getBoundingClientRect()

    if (isNil(frame)) {
      return
    }

    const centerX = frame.left + frame.width / 2
    const centerY = frame.top + frame.height / 2
    const distance = Math.hypot(event.clientX - centerX, event.clientY - centerY)

    corner.current = { centerX, centerY, distance: Math.max(1, distance) }
    startResize(event)
  }

  return { handleMove, handleResize, guides }
}
