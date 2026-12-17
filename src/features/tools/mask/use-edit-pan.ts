import { type Dispatch, type PointerEvent, type SetStateAction, useRef } from 'react'

import { clampOffset, type StageState } from './mask-stage-math'
import { useIsMaskTextOpen } from './mask-text-lock-store'

interface PanState {
  x: number
  y: number
  offsetX: number
  offsetY: number
}

export interface EditPanHandlers {
  handlePointerDown: (event: PointerEvent<HTMLDivElement>) => void
  handlePointerMove: (event: PointerEvent<HTMLDivElement>) => void
  handlePointerUp: (event: PointerEvent<HTMLDivElement>) => void
}

interface UseEditPanParams {
  state: StageState
  setState: Dispatch<SetStateAction<StageState>>
  setIsPanning: (isPanning: boolean) => void
  isPanMode: boolean
}

export function useEditPan(params: UseEditPanParams): EditPanHandlers {
  const { state, setState, setIsPanning, isPanMode } = params
  const isTextOpen = useIsMaskTextOpen()
  const panRef = useRef<PanState | null>(null)

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const isMiddle = event.button === 1
    const isHandPan = isPanMode && event.button === 0

    if (isTextOpen || (!isMiddle && !isHandPan)) {
      return
    }

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    panRef.current = { x: event.clientX, y: event.clientY, offsetX: state.x, offsetY: state.y }
    setIsPanning(true)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current

    if (!pan) {
      return
    }

    setState((current) => {
      return clampOffset({
        ...current,
        x: pan.offsetX + event.clientX - pan.x,
        y: pan.offsetY + event.clientY - pan.y,
      })
    })
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    panRef.current = null
    setIsPanning(false)
  }

  return { handlePointerDown, handlePointerMove, handlePointerUp }
}
