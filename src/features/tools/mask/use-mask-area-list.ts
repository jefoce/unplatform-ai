'use client'

import { isNil } from 'lodash-es'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import type { MaskTransport } from '@/core/mask/transport'
import { blankMask } from '@/core/tools/mask/masks'

import { clampRect, type MaskPoint, rectMask } from './mask-area-geometry'
import { areaOf, type MaskAreaItem, maskOfArea, withMask } from './mask-area-model'
import { useMaskAreaMutations } from './use-mask-area-mutations'
import type { MaskHistoryState } from './use-mask-history'

interface UseMaskAreaListParams {
  areas: MaskAreaItem[]
  setAreas: (update: (current: MaskAreaItem[]) => MaskAreaItem[]) => void
  activeId: string | null
  setActiveId: (id: string | null) => void
  history: MaskHistoryState
  width: number
  height: number
  load: (mask: Uint8Array) => void
  transport: MaskTransport
  labelTemplate: string
}

export interface MaskAreaListActions {
  onSelectArea: (id: string) => void
  onCreateBrush: () => void
  onCreateRect: (rect: MaskAreaRect, refId: string | null) => void
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onMoveArea: (id: string, shift: MaskPoint) => void
  onDeleteArea: (id: string) => void
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetPrompt: (id: string, prompt: string) => void
}

/**
 * Selection, creation, resize and shape changes for the area list.
 */
export function useMaskAreaList(params: UseMaskAreaListParams): MaskAreaListActions {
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

  const onSelectArea = (id: string) => {
    const chosen = areas.find((area) => {
      return area.id === id
    })

    if (isNil(chosen) || id === activeId) {
      return
    }

    setAreas((current) => {
      return withMask({ areas: current, id: activeId, mask: history.mask })
    })

    setActiveId(id)
    load(maskOfArea({ area: chosen, width, height }) ?? blankMask(width, height))
  }

  const appendArea = (area: MaskAreaItem, mask: Uint8Array) => {
    setAreas((current) => {
      return [...withMask({ areas: current, id: activeId, mask: history.mask }), area]
    })

    setActiveId(area.id)
    load(mask)
  }

  const onCreateBrush = () => {
    const mask = blankMask(width, height)

    appendArea(areaOf({ shape: 'brush', rect: null, mask, refId: null, refVersionId: null }), mask)
  }

  const onCreateRect = (rect: MaskAreaRect, refId: string | null) => {
    const next = clampRect(rect)
    const mask = rectMask({ rect: next, width, height })

    const area = areaOf({
      shape: 'rect',
      rect: next,
      mask,
      refId,
      refVersionId: refId,
    })

    appendArea(area, mask)
  }

  const mutations = useMaskAreaMutations({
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
  })

  return { onSelectArea, onCreateBrush, onCreateRect, ...mutations }
}
