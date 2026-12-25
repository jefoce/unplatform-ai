'use client'

import { type RefObject, useRef, useState } from 'react'
import { clamp, isNil } from 'lodash-es'

import { type ClipMask, MASK_SIZE_MAX, MASK_SIZE_MIN } from '@/core/editor/clip-mask'
import { NO_LINES } from '@/core/editor/stage-snap'
import type { PixelSize } from '@/core/media/geometry'

import { changeSelected } from './editor-commands'
import { useEditorStore } from './editor-store'
import { snapMaskMove, snapMaskSize } from './snap-mask'
import { useGesture } from './use-gesture'

/** `frameRef` is the frame around the mask, with its own turn. */
interface MaskDragParams {
  frameRef: RefObject<HTMLDivElement | null>

  /** Turn of the clip in degrees. */
  clipTurn: number
}

/** The handles of a circle sit on its edge, this far from the middle to the corners of its frame. */
export const CIRCLE_REACH = Math.SQRT1_2

interface Way {
  x: number
  y: number
}

/** A way on the screen as seen by something that is turned. */
function turnedWay(way: Way, degrees: number): Way {
  const angle = (degrees * Math.PI) / 180

  return {
    x: way.x * Math.cos(angle) + way.y * Math.sin(angle),
    y: way.y * Math.cos(angle) - way.x * Math.sin(angle),
  }
}

function changeMask(change: (mask: ClipMask) => ClipMask): void {
  changeSelected((clip) => {
    if (isNil(clip.mask)) {
      return clip
    }

    return { ...clip, mask: change(clip.mask) }
  })
}

function side(length: number, whole: number): number {
  return clamp((Math.abs(length) * 2) / whole, MASK_SIZE_MIN, MASK_SIZE_MAX)
}

/** Moves and sizes the mask of the selected clip on the player. One drag is one undo step. */
export function useMaskDrag(params: MaskDragParams) {
  const { frameRef, clipTurn } = params
  const middle = useRef<Way>({ x: 0, y: 0 })
  const [guides, setGuides] = useState(NO_LINES)
  const { commit, cancelDrag } = useEditorStore.getState()

  const finish = () => {
    setGuides(NO_LINES)
    commit()
  }

  const cancel = () => {
    setGuides(NO_LINES)
    cancelDrag()
  }

  /** Size of the clip picture on the screen, without its turn. */
  const pictureSize = (): PixelSize => {
    const picture = frameRef.current?.parentElement

    return { width: picture?.clientWidth ?? 1, height: picture?.clientHeight ?? 1 }
  }

  /** The player can be zoomed, which `clientWidth` does not know. */
  const screenScale = (): number => {
    const canvas = frameRef.current?.closest<HTMLElement>('[data-stage-layer]')

    return (canvas?.getBoundingClientRect().width ?? 1) / (canvas?.clientWidth ?? 1)
  }

  const handleMove = useGesture({
    onMove: ({ dx, dy }) => {
      const { width, height } = pictureSize()
      const scale = screenScale()
      const way = turnedWay({ x: dx / scale, y: dy / scale }, clipTurn)

      changeMask((mask) => {
        const moved = {
          ...mask,
          x: clamp(mask.x + way.x / width, 0, 1),
          y: clamp(mask.y + way.y / height, 0, 1),
        }

        const snapped = snapMaskMove(moved, { size: { width, height }, scale })

        setGuides(snapped.guides)

        return snapped.mask
      })
    },
    onEnd: finish,
    onCancel: cancel,
  })

  const startResize = useGesture({
    onMove: ({ event }) => {
      const { width, height } = pictureSize()
      const scale = screenScale()

      const way = {
        x: (event.clientX - middle.current.x) / scale,
        y: (event.clientY - middle.current.y) / scale,
      }

      changeMask((mask) => {
        const corner = turnedWay(way, clipTurn + mask.turn)
        const isCircle = mask.shape === 'ellipse'
        const reach = isCircle ? CIRCLE_REACH : 1

        const sized = {
          ...mask,
          width: side(corner.x / reach, width),
          height: side(corner.y / reach, height),
        }

        const snapped = snapMaskSize(sized, { size: { width, height }, scale })

        setGuides(snapped.guides)

        return snapped.mask
      })
    },
    onEnd: finish,
    onCancel: cancel,
  })

  const handleResize = (event: React.PointerEvent<HTMLElement>) => {
    const box = frameRef.current?.getBoundingClientRect()

    if (!isNil(box)) {
      middle.current = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      startResize(event)
    }
  }

  return { handleMove, handleResize, guides }
}
