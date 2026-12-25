'use client'

import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { placeTrack, type Speech, trackOffset } from '@/core/scene/speech'
import { toastError } from '@/lib/notify'

import { moveVoice } from './voice-actions'

const KEY_STEP_SECONDS = 0.1

interface TrackDrag {
  startX: number
  startOffset: number
  secondsPerPixel: number
}

type TrackEvent = PointerEvent<HTMLDivElement>

interface TrackHandlers {
  onPointerDown: (event: TrackEvent) => void
  onPointerMove: (event: TrackEvent) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
}

interface UseVoiceDragParams {
  objectId: string
  speech: Speech
  clipSeconds: number
}

/** `offset` is where the track lies on the clip, in seconds, also while it is dragged. */
interface VoiceDrag {
  offset: number

  /** The mouth movement of the new part is being made. */
  isMoving: boolean
  handlers: TrackHandlers
}

/** Moves the voice with the pointer or the arrow keys. The scene changes when it is let go. */
export function useVoiceDrag(params: UseVoiceDragParams): VoiceDrag {
  const { objectId, speech, clipSeconds } = params
  const dragRef = useRef<TrackDrag | null>(null)
  const movesRef = useRef(0)
  const [wanted, setWanted] = useState<number | null>(null)
  const [isMoving, setIsMoving] = useState(false)
  const offset = wanted ?? trackOffset(speech)

  const allowed = (seconds: number): number => {
    return trackOffset(placeTrack(seconds, { length: speech.length, clipSeconds }))
  }

  const move = async (seconds: number): Promise<void> => {
    const count = (movesRef.current += 1)

    setWanted(seconds)
    setIsMoving(true)

    try {
      await moveVoice(objectId, seconds)
    } catch (error) {
      toastError(error)
    }

    // A newer move is still on its way.
    if (count === movesRef.current) {
      setWanted(null)
      setIsMoving(false)
    }
  }

  const onPointerDown = (event: TrackEvent): void => {
    const width = event.currentTarget.parentElement?.getBoundingClientRect().width ?? 1

    event.currentTarget.setPointerCapture(event.pointerId)

    dragRef.current = {
      startX: event.clientX,
      startOffset: offset,
      secondsPerPixel: clipSeconds / width,
    }
  }

  const onPointerMove = (event: TrackEvent): void => {
    const drag = dragRef.current

    if (!isNil(drag)) {
      setWanted(allowed(drag.startOffset + (event.clientX - drag.startX) * drag.secondsPerPixel))
    }
  }

  const onPointerUp = (): void => {
    const isDragged = !isNil(dragRef.current) && !isNil(wanted)

    dragRef.current = null

    if (isDragged) {
      void move(offset)
    }
  }

  const onPointerCancel = (): void => {
    dragRef.current = null
    setWanted(null)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const steps = { ArrowLeft: -1, ArrowRight: 1 }[event.key]

    if (!isNil(steps)) {
      event.preventDefault()
      void move(allowed(offset + steps * KEY_STEP_SECONDS))
    }
  }

  return {
    offset,
    isMoving,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown },
  }
}
