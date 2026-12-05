'use client'

import { isEmpty } from 'lodash-es'
import type { MouseEvent } from 'react'

import { isOneOf } from '@/core/guards'
import { MASK_AREA_SHAPES, type MaskAreaShape } from '@/core/mask/areas'
import { cn } from '@/lib/cn'
import { OptionPopover } from '@/ui/OptionPopover'

import type { MaskAreaItem } from './mask-area-model'

interface MaskAreaVersion {
  id: string
  label: string
}

interface MaskAreaPopoverProps {
  area: MaskAreaItem
  versions: MaskAreaVersion[]
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetVersion: (id: string, versionId: string) => void
  onDelete: (id: string) => void
}

const SHAPE_LABELS: Record<MaskAreaShape, string> = {
  rect: 'Rectangle',
  brush: 'Brushed',
}

/**
 * Shape, version and delete controls for one selected area.
 */
export function MaskAreaPopover(props: MaskAreaPopoverProps) {
  const { area, versions } = props

  const handleShape = (event: MouseEvent<HTMLButtonElement>) => {
    const shape = event.currentTarget.value

    if (isOneOf(MASK_AREA_SHAPES, shape)) {
      props.onSetShape(area.id, shape)
    }
  }

  const handleVersion = (versionId: string) => {
    props.onSetVersion(area.id, versionId)
  }

  const handleDelete = () => {
    props.onDelete(area.id)
  }

  const versionOptions = versions.map((version) => {
    return version.id
  })

  const versionLabels = versions.reduce<Record<string, string>>((labels, version) => {
    labels[version.id] = version.label

    return labels
  }, {})

  return (
    <div data-mask-area-popover className="flex flex-col gap-3 p-1">
      <div className="flex flex-col gap-1.5">
        <p className="text-xxs font-medium text-fg-3">Shape</p>
        <div className="flex items-center gap-1">
          {MASK_AREA_SHAPES.map((shape) => {
            const isActive = area.shape === shape

            return (
              <button
                key={shape}
                type="button"
                aria-pressed={isActive}
                value={shape}
                onClick={handleShape}
                className={cn(
                  'rounded-chip px-2 py-1 text-xxs font-semibold text-fg-2 hover:bg-hover hover:text-fg',
                  isActive && 'bg-accent/15 text-accent',
                )}
              >
                {SHAPE_LABELS[shape]}
              </button>
            )
          })}
        </div>
      </div>

      {!isEmpty(versions) && versions.length >= 2 && (
        <OptionPopover
          label="Version"
          options={versionOptions}
          labels={versionLabels}
          value={area.refVersionId ?? versionOptions[0] ?? ''}
          onValueChange={handleVersion}
        />
      )}

      <button
        type="button"
        data-remove-area
        onClick={handleDelete}
        className="self-start rounded-chip px-2 py-1 text-xxs font-semibold text-danger hover:bg-danger/10"
      >
        Remove area
      </button>
    </div>
  )
}
