'use client'

import { useEffect } from 'react'

import { MASK_LIMIT, type MaskColor, type MaskSlot } from '@/core/tools/mask/masks'
import { syncMaskRegionCount, useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import { MaskAddTile } from './mask-add-tile'
import { MaskReferenceTile } from './mask-reference-tile'

const VISIBLE_TILES = 4

interface MaskReferenceTilesProps {
  slots: MaskSlot[]
  activeId: MaskColor | null
  canAdd: boolean
  onAdd: () => void
  onSelect: (id: MaskColor) => void
}

/**
 * Quad tile row for the mask regions. Extra tiles collapse into a +N badge.
 */
export function MaskReferenceTiles(props: MaskReferenceTilesProps) {
  const { slots, activeId, canAdd } = props

  const regions = useMaskRegionsStore((state) => {
    return state.regions
  })

  const link = useMaskRegionsStore((state) => {
    return state.link
  })

  const slotCount = slots.length

  useEffect(() => {
    syncMaskRegionCount(slotCount)
  }, [slotCount])

  const visible = slots.slice(0, VISIBLE_TILES)
  const overflow = slots.length - visible.length

  return (
    <div data-ref-grid className="grid grid-cols-4 gap-1.5">
      {visible.map((slot, index) => {
        const regionIndex = index + 1

        const region = regions.find((entry) => {
          return entry.index === regionIndex
        })

        return (
          <MaskReferenceTile
            key={slot.id}
            slot={slot}
            regionIndex={regionIndex}
            isActive={slot.id === activeId}
            linkedCount={region?.refIds.length ?? 0}
            onSelect={props.onSelect}
            onLink={link}
          />
        )
      })}

      {canAdd && overflow === 0 && <MaskAddTile onClick={props.onAdd} />}

      {overflow > 0 && (
        <span
          data-ref-overflow
          className="flex h-16 min-w-0 items-center justify-center rounded-lg bg-surface-2 text-xs font-semibold text-fg-2 tabular-nums"
        >
          {`+${String(overflow)}`}
        </span>
      )}

      {canAdd && overflow > 0 && <MaskAddTile onClick={props.onAdd} />}

      <span className="col-span-4 text-xxs text-fg-3 tabular-nums">
        {`${String(slots.length)}/${String(MASK_LIMIT)} masks`}
      </span>
    </div>
  )
}
