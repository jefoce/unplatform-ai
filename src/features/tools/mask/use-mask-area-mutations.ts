'use client'

import { useEffect, useRef } from 'react'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import type { MaskTransport } from '@/core/mask/transport'

import type { MaskPoint } from './mask-area-geometry'
import { type MaskAreaItem, updateArea } from './mask-area-model'
import { deleteAreaOf, moveAreaOf, setShapeOf, updateRectOf } from './mask-area-ops'
import type { MaskHistoryState } from './use-mask-history'

interface UseMaskAreaMutationsParams {
  areas: MaskAreaItem[]
  setAreas: (updater: (current: MaskAreaItem[]) => MaskAreaItem[]) => void
  activeId: string | null
  setActiveId: (id: string | null) => void
  history: MaskHistoryState
  width: number
  height: number
  load: (mask: Uint8Array) => void
  transport: MaskTransport
  labelTemplate: string
}

export interface MaskAreaMutations {
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onMoveArea: (id: string, shift: MaskPoint) => void
  onDeleteArea: (id: string) => void
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetPrompt: (id: string, prompt: string) => void
}

/**
 * Rect move, resize, delete and shape changes for the area list.
 */
export function useMaskAreaMutations(params: UseMaskAreaMutationsParams): MaskAreaMutations {
  const {
    areas,
    setAreas,
    activeId,
    setActiveId,
    history,
    width,
    height,
    load,
    transport,
    labelTemplate,
  } = params

  const areasRef = useRef(areas)

  useEffect(() => {
    areasRef.current = areas
  }, [areas])

  const onUpdateRect = (id: string, rect: MaskAreaRect) => {
    updateRectOf({
      areasRef,
      activeId,
      historyMask: history.mask,
      width,
      height,
      id,
      rect,
      setAreas,
      load,
    })
  }

  const onMoveArea = (id: string, shift: MaskPoint) => {
    moveAreaOf({
      areasRef,
      activeId,
      historyMask: history.mask,
      width,
      height,
      id,
      shift,
      setAreas,
      load,
    })
  }

  const onDeleteArea = (id: string) => {
    deleteAreaOf({
      areasRef,
      activeId,
      width,
      height,
      id,
      setAreas,
      setActiveId,
      load,
      transport,
      labelTemplate,
    })
  }

  const onSetShape = (id: string, shape: MaskAreaShape) => {
    setShapeOf({
      areas,
      id,
      shape,
      activeId,
      historyMask: history.mask,
      width,
      height,
      setAreas,
      load,
    })
  }

  const onSetPrompt = (id: string, prompt: string) => {
    setAreas((current) => {
      return updateArea({ areas: current, id, patch: { prompt } })
    })
  }

  return { onUpdateRect, onMoveArea, onDeleteArea, onSetShape, onSetPrompt }
}
