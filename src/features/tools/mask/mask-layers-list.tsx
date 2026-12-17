'use client'

import { useMemo } from 'react'
import { isNil, keyBy } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { type MaskRefItem, useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { Button } from '@/ui/Button'

import type { MaskAreaItem } from './mask-area-model'
import { MaskLayerRow } from './mask-layer-row'

interface MaskLayersListProps {
  areas: MaskAreaItem[]
  activeId: string | null
  width: number
  height: number
  onAdd: () => void
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onDropUpload: (areaId: string, item: UploadItem) => void
  onRemoveReference: (refId: string) => void
  onReplaceVersion: (refId: string, item: UploadItem) => void
}

/**
 * Compact list of mask layers, one row per area.
 */
export function MaskLayersList(props: MaskLayersListProps) {
  const items = useMaskRefsStore((state) => {
    return state.items
  })

  const refsById = useMemo(() => {
    return keyBy(items, (item: MaskRefItem) => {
      return item.id
    })
  }, [items])

  return (
    <div
      data-mask-layers
      data-mask-refs-area
      className="flex h-40 min-h-0 shrink-0 flex-col gap-1 rounded-control border border-line bg-surface-2 p-1"
    >
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        data-mask-add-layer
        onClick={props.onAdd}
      >
        + Layer
      </Button>

      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {props.areas.map((area, index) => {
          let maskReference: MaskRefItem | null = null

          if (!isNil(area.refId)) {
            maskReference = refsById[area.refId] ?? null
          }

          return (
            <MaskLayerRow
              key={area.id}
              area={area}
              number={index + 1}
              reference={maskReference}
              width={props.width}
              height={props.height}
              isSelected={area.id === props.activeId}
              onSelect={props.onSelect}
              onDelete={props.onDelete}
              onDropUpload={props.onDropUpload}
              onRemoveReference={props.onRemoveReference}
              onReplaceVersion={props.onReplaceVersion}
            />
          )
        })}
      </div>
    </div>
  )
}
