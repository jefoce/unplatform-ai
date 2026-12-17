'use client'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { isMaskEditVersion } from '@/lib/mask-version-edit'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { MaskVersionEditButton } from '@/ui/MaskVersionEditButton'
import { RetryImage } from '@/ui/RetryImage'

import { type RefVersionRow, refVersionSize, refVersionThumb } from './reference-versions'

interface ReferenceVersionRowProps {
  recordId: string
  row: RefVersionRow
  isUsed: boolean
  onHover: (version: EditVersion) => void
  onHoverEnd: () => void
  onSelect: (versionId: string) => void
}

/**
 * One version in the chip popover. Hover or focus drives the large preview.
 */
export function ReferenceVersionRow(props: ReferenceVersionRowProps) {
  const { recordId, row, isUsed } = props
  const size = refVersionSize(row.version)
  const selectedAttr = isUsed ? 'true' : undefined

  const handleHover = (): void => {
    props.onHover(row.version)
  }

  const handleSelect = (): void => {
    props.onSelect(row.version.id)
  }

  let thumb = (
    <RetryImage
      src={refVersionThumb({ recordId, version: row.version, w: 80 })}
      alt=""
      aria-hidden
      className="size-full object-cover"
    />
  )

  if (row.version.hasAlpha) {
    thumb = (
      <AlphaChecker as="span" className="block size-full rounded-[inherit]">
        {thumb}
      </AlphaChecker>
    )
  }

  let editSlot = (
    <span data-edit-slot="" data-edit-empty="" aria-hidden className="size-7 shrink-0" />
  )

  if (isMaskEditVersion(row.version)) {
    editSlot = <MaskVersionEditButton version={row.version} />
  }

  return (
    <div
      data-selected={selectedAttr}
      onMouseEnter={handleHover}
      onMouseLeave={props.onHoverEnd}
      className={cn(
        'flex w-full items-center gap-1 rounded-chip px-1 py-1.5 transition-colors hover:bg-hover',
        isUsed && 'bg-hover',
      )}
    >
      <button
        type="button"
        aria-current={selectedAttr}
        onFocus={handleHover}
        onClick={handleSelect}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <span className="relative size-8 shrink-0 overflow-hidden rounded-chip bg-vignette-mid">
          {thumb}
        </span>

        <span className="flex min-w-0 flex-col">
          <span className="truncate text-xs font-medium text-fg">{row.label}</span>
          {!isNil(size) && <span className="text-xxs text-fg-2 tabular-nums">{size}</span>}
        </span>
      </button>

      {editSlot}
    </div>
  )
}
