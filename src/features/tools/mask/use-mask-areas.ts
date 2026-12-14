'use client'

import { isNil } from 'lodash-es'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import { maskTransportForPreset } from '@/core/mask/images'
import type { MaskTransport } from '@/core/mask/transport'
import type { ImagePreset } from '@/core/presets/image/types'
import { blankMask } from '@/core/tools/mask/masks'

import type { MaskPoint } from './mask-area-geometry'
import { type MaskAreaItem, type MaskRefReplaceParams, refUsageOf } from './mask-area-model'
import type { MaskDocSnapshot } from './mask-doc'
import { useMaskAreaList } from './use-mask-area-list'
import { useMaskAreaRefs } from './use-mask-area-refs'
import { useMaskAreasBase } from './use-mask-areas-base'
import type { MaskHistorySize, MaskHistoryState } from './use-mask-history'
import type { MaskEditorTarget } from './use-mask-target'

export interface MaskAreasState {
  areas: MaskAreaItem[]
  activeId: string | null
  masks: Uint8Array[]
  hasContent: boolean
  isReady: boolean
  refUsage: Record<string, number>
  onSelectArea: (id: string) => void
  onCreateBrush: () => void
  onCreateRect: (rect: MaskAreaRect, refId: string | null) => void
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onMoveArea: (id: string, shift: MaskPoint) => void
  onDeleteArea: (id: string) => void
  onAssignRef: (id: string, refId: string | null) => void
  onUnassignRef: (refId: string) => void
  onRemoveReference: (refId: string) => void
  onRemoveRef: (refId: string) => void
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetPrompt: (id: string, prompt: string) => void
  onSetVersion: (id: string, versionId: string | null) => void
  onReplaceRef: (params: MaskRefReplaceParams) => void
  restore: (snapshot: MaskDocSnapshot) => void
  save: () => Promise<void>
}

interface UseMaskAreasParams {
  target: MaskEditorTarget | null
  size: MaskHistorySize | null
  history: MaskHistoryState
  preset: ImagePreset | null
}

/**
 * One mask document made of numbered areas, each with its own mask or rect.
 */
export function useMaskAreas(params: UseMaskAreasParams): MaskAreasState {
  const { preset } = params
  const base = useMaskAreasBase(params)

  let transport: MaskTransport = 'guide'

  if (!isNil(preset)) {
    transport = maskTransportForPreset(preset, base.areas.length)
  }

  const labelTemplate = preset?.refLabel ?? 'image {n}'

  const list = useMaskAreaList({
    areas: base.views,
    setAreas: base.setAreas,
    activeId: base.activeId,
    setActiveId: base.setActiveId,
    history: base.history,
    width: base.width,
    height: base.height,
    load: base.history.load,
    transport,
    labelTemplate,
  })

  const refs = useMaskAreaRefs({
    areas: base.areas,
    activeId: base.activeId,
    width: base.width,
    height: base.height,
    setAreas: base.setAreas,
    setActiveId: base.setActiveId,
    load: base.history.load,
    transport,
    labelTemplate,
  })

  const restore = (snapshot: MaskDocSnapshot) => {
    const active = snapshot.areas.find((area) => {
      return area.id === snapshot.activeId
    })

    base.setAreas(snapshot.areas)
    base.setActiveId(snapshot.activeId)
    base.history.load(active?.mask ?? blankMask(base.width, base.height))
  }

  return {
    areas: base.views,
    activeId: base.activeId,
    masks: base.masks,
    hasContent: base.hasContent,
    isReady: base.isReady,
    refUsage: refUsageOf(base.views),
    save: base.save,
    restore,
    ...list,
    ...refs,
  }
}
