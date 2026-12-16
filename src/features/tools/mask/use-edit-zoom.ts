import { type PointerEvent, type RefObject, useState, type WheelEvent } from 'react'
import { clamp } from 'lodash-es'

import { isOwnEvent } from '@/lib/events'

import {
  clampOffset,
  FIT_STATE,
  MAX_SCALE,
  MIN_SCALE,
  PINCH_FACTOR,
  type StageState,
  ZOOM_STEP,
} from './mask-stage-math'
import { useIsMaskTextOpen } from './mask-text-lock-store'
import { useEditPan } from './use-edit-pan'

function wheelStep(deltaY: number): number {
  if (deltaY < 0) {
    return ZOOM_STEP
  }

  return 1 / ZOOM_STEP
}

export interface EditZoomState {
  state: StageState
  isPanning: boolean
  transform: string
  handleWheel: (event: WheelEvent<HTMLDivElement>) => void
  handlePointerDown: (event: PointerEvent<HTMLDivElement>) => void
  handlePointerMove: (event: PointerEvent<HTMLDivElement>) => void
  handlePointerUp: (event: PointerEvent<HTMLDivElement>) => void
  handleZoomIn: () => void
  handleZoomOut: () => void
  handleFit: () => void
}

interface UseEditZoomParams {
  containerRef: RefObject<HTMLDivElement | null>
  resetKey: string
  isPanMode: boolean
}

export function useEditZoom(params: UseEditZoomParams): EditZoomState {
  const { containerRef, resetKey, isPanMode } = params
  const isTextOpen = useIsMaskTextOpen()
  const [state, setState] = useState<StageState>(FIT_STATE)
  const [isPanning, setIsPanning] = useState(false)
  const [lastResetKey, setLastResetKey] = useState(resetKey)

  if (lastResetKey !== resetKey) {
    setLastResetKey(resetKey)
    setState(FIT_STATE)
  }

  const pan = useEditPan({ state, setState, setIsPanning, isPanMode })

  interface ZoomAtParams {
    factor: number
    clientX: number
    clientY: number
  }

  const zoomAt = (params: ZoomAtParams) => {
    const { factor, clientX, clientY } = params

    const rect = containerRef.current?.getBoundingClientRect()

    if (!rect) {
      return
    }

    setState((current) => {
      const scale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE)
      const ratio = scale / current.scale
      const pointX = clientX - rect.left - rect.width / 2
      const pointY = clientY - rect.top - rect.height / 2

      return clampOffset({
        scale,
        x: pointX - (pointX - current.x) * ratio,
        y: pointY - (pointY - current.y) * ratio,
      })
    })
  }

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (!isOwnEvent(event)) {
      return
    }

    event.preventDefault()

    if (isTextOpen) {
      return
    }

    let factor = wheelStep(event.deltaY)

    if (event.ctrlKey) {
      factor = Math.exp(-event.deltaY * PINCH_FACTOR)
    }

    zoomAt({ factor, clientX: event.clientX, clientY: event.clientY })
  }

  const handleZoomIn = () => {
    setState((current) => {
      return clampOffset({
        ...current,
        scale: clamp(current.scale * ZOOM_STEP, MIN_SCALE, MAX_SCALE),
      })
    })
  }

  const handleZoomOut = () => {
    setState((current) => {
      return clampOffset({
        ...current,
        scale: clamp(current.scale / ZOOM_STEP, MIN_SCALE, MAX_SCALE),
      })
    })
  }

  const handleFit = () => {
    setState(FIT_STATE)
  }

  return {
    state,
    isPanning,
    transform: `translate3d(${state.x}px, ${state.y}px, 0) scale(${state.scale})`,
    handleWheel,
    handlePointerDown: pan.handlePointerDown,
    handlePointerMove: pan.handlePointerMove,
    handlePointerUp: pan.handlePointerUp,
    handleZoomIn,
    handleZoomOut,
    handleFit,
  }
}
