'use client'

import { useMemo, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import { useMaskRefsStore } from '@/features/shared/mask-refs-store'

import { MaskAreaBrush } from './mask-area-brush'
import { maskCentroid, type MaskPoint } from './mask-area-geometry'
import {
  type MaskAreaActions,
  type MaskAreaItem,
  type MaskAreaSize,
  type MaskAreaVersion,
  maskOfArea,
} from './mask-area-model'
import { MaskAreaRectView } from './mask-area-rect'
import { MaskDragOutline } from './mask-drag-outline'

interface MaskAreaLayerProps {
  areas: MaskAreaItem[]
  activeId: string | null
  width: number
  height: number
  promptMaxChars: number | null
  onSelect: (id: string) => void
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onMoveArea: (id: string, shift: MaskPoint) => void
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetPrompt: (id: string, prompt: string) => void
  onSetVersion: (id: string, versionId: string) => void
  onDelete: (id: string) => void
}

interface MaskRefView {
  id: string
  label: string
  src: string
}

interface AreaView {
  area: MaskAreaItem
  number: number
  ref: MaskRefView | null
  isSelected: boolean
  centroid: MaskPoint | null
}

const VERSIONS: MaskAreaVersion[] = []

interface BuildViewsParams {
  areas: MaskAreaItem[]
  refs: MaskRefView[]
  activeId: string | null
  width: number
  height: number
}

interface AreaViewModel {
  rect: AreaView[]
  brush: AreaView[]
}

function refOf(refsById: Record<string, MaskRefView>, refId: string | null): MaskRefView | null {
  if (isNil(refId)) {
    return null
  }

  return refsById[refId] ?? null
}

interface CentroidOfParams {
  area: MaskAreaItem
  width: number
  height: number
}

function centroidOf(params: CentroidOfParams): MaskPoint | null {
  const { area, width, height } = params

  if (area.shape !== 'brush' || width <= 0 || height <= 0) {
    return null
  }

  const mask = maskOfArea({ area, width, height })

  if (isNil(mask)) {
    return null
  }

  const centroid = maskCentroid({ mask, width, height })

  if (isNil(centroid)) {
    return null
  }

  return { x: centroid.x / width, y: centroid.y / height }
}

function buildViews(params: BuildViewsParams): AreaViewModel {
  const { areas, refs, activeId, width, height } = params
  const refsById: Record<string, MaskRefView> = {}
  const rect: AreaView[] = []
  const brush: AreaView[] = []

  for (const ref of refs) {
    refsById[ref.id] = ref
  }

  for (const [index, area] of areas.entries()) {
    const centroid = centroidOf({ area, width, height })

    const view: AreaView = {
      area,
      number: index + 1,
      ref: refOf(refsById, area.refId),
      isSelected: activeId === area.id,
      centroid,
    }

    if (area.shape === 'rect') {
      rect.push(view)

      continue
    }

    if (!isNil(centroid)) {
      brush.push(view)
    }
  }

  return { rect, brush }
}

/**
 * Overlay of numbered rect and brush areas above the mask canvas.
 */
export function MaskAreaLayer(props: MaskAreaLayerProps) {
  const items = useMaskRefsStore((state) => {
    return state.items
  })

  const refs = useMemo<MaskRefView[]>(() => {
    return items.map((item) => {
      return { id: item.id, label: item.label, src: item.src }
    })
  }, [items])

  const views = useMemo(() => {
    return buildViews({
      areas: props.areas,
      refs,
      activeId: props.activeId,
      width: props.width,
      height: props.height,
    })
  }, [props.areas, refs, props.activeId, props.width, props.height])

  const [outline, setOutline] = useState<MaskAreaRect | null>(null)

  const size: MaskAreaSize = { width: props.width, height: props.height }

  const actions: MaskAreaActions = {
    versions: VERSIONS,
    onSetShape: props.onSetShape,
    onSetVersion: props.onSetVersion,
    onSetPrompt: props.onSetPrompt,
    onDelete: props.onDelete,
  }

  return (
    <div data-mask-area-layer className="pointer-events-none absolute inset-0 z-10">
      {views.rect.map((view) => {
        return (
          <MaskAreaRectView
            key={view.area.id}
            area={view.area}
            number={view.number}
            src={view.ref?.src ?? null}
            refLabel={view.ref?.label ?? null}
            isSelected={view.isSelected}
            size={size}
            promptMaxChars={props.promptMaxChars}
            actions={actions}
            onSelect={props.onSelect}
            onUpdateRect={props.onUpdateRect}
            onOutline={setOutline}
          />
        )
      })}

      {views.brush.map((view) => {
        if (isNil(view.centroid)) {
          return null
        }

        return (
          <MaskAreaBrush
            key={view.area.id}
            area={view.area}
            number={view.number}
            src={view.ref?.src ?? null}
            label={view.ref?.label ?? null}
            centroid={view.centroid}
            isSelected={view.isSelected}
            size={size}
            promptMaxChars={props.promptMaxChars}
            actions={actions}
            onSelect={props.onSelect}
            onMoveArea={props.onMoveArea}
            onOutline={setOutline}
          />
        )
      })}

      <MaskDragOutline rect={outline} />
    </div>
  )
}
