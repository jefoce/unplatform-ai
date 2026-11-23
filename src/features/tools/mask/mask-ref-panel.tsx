'use client'

import { isNil } from 'lodash-es'
import type { DragEvent } from 'react'

import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

interface MaskRefPanelProps {
  refs?: MaskEditorRef[]
  activeRegionIndex: number
}

function handleDragStart(event: DragEvent<HTMLImageElement>, refId: string): void {
  event.dataTransfer.setData('text/plain', refId)
}

/**
 * Draggable extra refs and the region number each one points at.
 */
export function MaskRefPanel(props: MaskRefPanelProps) {
  const { refs } = props

  const regions = useMaskRegionsStore((state) => {
    return state.regions
  })

  const link = useMaskRegionsStore((state) => {
    return state.link
  })

  if (isNil(refs) || refs.length === 0) {
    return null
  }

  return (
    <div
      data-mask-ref-panel
      className="absolute bottom-3 left-3 z-20 flex w-32 flex-col gap-2 rounded-xl bg-page/80 p-2"
    >
      {refs.map((ref) => {
        const region = regions.find((entry) => {
          return entry.refIds.includes(ref.id)
        })

        const handleStart = (event: DragEvent<HTMLImageElement>): void => {
          handleDragStart(event, ref.id)
        }

        const handleLink = (): void => {
          link(props.activeRegionIndex, ref.id)
        }

        let regionLabel = 'Unlinked'

        if (!isNil(region)) {
          regionLabel = `Area ${String(region.index)}`
        }

        return (
          <button
            key={ref.id}
            type="button"
            onClick={handleLink}
            className="flex items-center gap-2 rounded-md p-1 text-left hover:bg-fg/10"
          >
            {/* Remote thumbnail. The panel is a local, fixed-size list. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- small ref thumb */}
            <img
              src={ref.src}
              alt=""
              draggable
              onDragStart={handleStart}
              className="size-8 rounded-md object-cover"
            />
            <span className="flex flex-col text-xxs">
              <span className="text-fg-2">{ref.label}</span>
              <span>{regionLabel}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
