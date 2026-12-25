'use client'

import { type RefObject, useRef, useState } from 'react'
import { clamp, isNil } from 'lodash-es'

import { changePose, isAnimated, motionAt } from '@/core/editor/motion'
import type { ClipBox } from '@/core/editor/types'

import { changeSelected } from './editor-commands'
import { useEditorStore } from './editor-store'
import { useGesture } from './use-gesture'

interface StageGuides {
  isCenterX: boolean
  isCenterY: boolean
}

const NO_GUIDES: StageGuides = { isCenterX: false, isCenterY: false }

/** Share of the canvas within which a picture sticks to the middle. */
const CENTER_SNAP = 0.012
const MIN_SCALE = 0.05
const MAX_BOX = 4

/** Part of the canvas a picture must still touch. */
const REACH = 0.02

interface SnappedStart {
  value: number
  isSnapped: boolean
}

function snapToCenter(start: number, length: number): SnappedStart {
  const centered = 0.5 - length / 2

  if (Math.abs(start - centered) < CENTER_SNAP) {
    return { value: centered, isSnapped: true }
  }

  return { value: start, isSnapped: false }
}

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

/**
 * Moves and scales the selected picture on the stage. With movement points it changes the pose
 * at the playhead, not the whole clip. `frame` is the clip frame shown.
 */
export function useStageDrag(layerRef: RefObject<HTMLDivElement | null>, frame: number) {
  const [guides, setGuides] = useState(NO_GUIDES)
  const corner = useRef<CornerStart | null>(null)
  const { commit, cancelDrag } = useEditorStore.getState()

  const finish = () => {
    setGuides(NO_GUIDES)
    commit()
  }

  const cancel = () => {
    setGuides(NO_GUIDES)
    cancelDrag()
  }

  const handleMove = useGesture({
    onMove: ({ dx, dy }) => {
      const layer = layerRef.current?.getBoundingClientRect()

      if (isNil(layer)) {
        return
      }

      changeSelected((clip) => {
        if (isAnimated(clip)) {
          const pose = motionAt(clip, frame)
          const place = { x: pose.x + dx / layer.width, y: pose.y + dy / layer.height }

          return changePose(clip, { frame, change: place })
        }

        const x = snapToCenter(clip.box.x + dx / layer.width, clip.box.width)
        const y = snapToCenter(clip.box.y + dy / layer.height, clip.box.height)

        setGuides({ isCenterX: x.isSnapped, isCenterY: y.isSnapped })

        return { ...clip, box: keepInReach({ ...clip.box, x: x.value, y: y.value }) }
      })
    },
    onEnd: finish,
    onCancel: cancel,
  })

  const startResize = useGesture({
    onMove: ({ event }) => {
      const start = corner.current

      if (isNil(start)) {
        return
      }

      const distance = Math.hypot(event.clientX - start.centerX, event.clientY - start.centerY)

      changeSelected((clip) => {
        if (isAnimated(clip)) {
          const zoom = motionAt(clip, frame).zoom * (distance / start.distance)

          return changePose(clip, { frame, change: { zoom } })
        }

        return { ...clip, box: keepInReach(scaledBox(clip.box, distance / start.distance)) }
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
