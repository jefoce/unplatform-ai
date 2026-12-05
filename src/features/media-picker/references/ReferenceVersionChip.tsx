'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { useHoverPreview } from '@/lib/use-hover-preview'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { refVersionPreviewSize, type RefVersionRow, refVersionRows } from './reference-versions'
import { ReferenceVersionColumn } from './ReferenceVersionColumn'
import { ReferenceVersionPreview } from './ReferenceVersionPreview'
import { useRecordVersions } from './use-record-versions'

interface ReferenceVersionChipProps {
  recordId: string
  versionCount: number
  selectedVersionId: string | null
  onSelect: (versionId: string) => void
}

/**
 * Version chip for a source with more than one version.
 * Opens a popover with the used version first and a large hover preview.
 */
export function ReferenceVersionChip(props: ReferenceVersionChipProps) {
  const { recordId, versionCount, selectedVersionId } = props
  const [isOpen, setIsOpen] = useState(false)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const stack = useRecordVersions(recordId, versionCount > 1)

  const hoverPreview = useHoverPreview(() => {
    setHoveredId(null)
  })

  let rows: RefVersionRow[] = []

  if (!isNil(stack)) {
    rows = refVersionRows(stack, selectedVersionId)
  }

  const used = rows[0]

  const hovered = rows.find((row) => {
    return row.version.id === hoveredId
  })

  let columnHeight = 0

  if (!isNil(used)) {
    // The column keeps the used preview height. Hover only changes the image.
    columnHeight = refVersionPreviewSize(used.version).height
  }

  if (versionCount < 2 || isNil(stack) || stack.versions.length < 2 || isNil(used)) {
    return null
  }

  const handleOpenChange = (isNextOpen: boolean): void => {
    setIsOpen(isNextOpen)

    if (!isNextOpen) {
      setHoveredId(null)
    }
  }

  const handleHover = (version: EditVersion): void => {
    hoverPreview.hold()
    setHoveredId(version.id)
  }

  const handleHoverEnd = (): void => {
    hoverPreview.release()
  }

  const handleSelect = (versionId: string): void => {
    props.onSelect(versionId)
    setIsOpen(false)
  }

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Chip
          size="sm"
          aria-label={`Version ${String(used.number)}, choose a reference version`}
          className="absolute right-1 bottom-1 z-20 h-5 bg-vignette px-1.5 text-xxs text-fg tabular-nums"
        >
          {`V${String(used.number)}`}
        </Chip>
      </PopoverTrigger>

      <PopoverContent
        data-version-popover
        side="top"
        align="end"
        sideOffset={6}
        className="w-auto max-w-none p-1.5"
      >
        <div className="flex items-stretch gap-2">
          <ReferenceVersionPreview recordId={recordId} version={(hovered ?? used).version} />

          <ReferenceVersionColumn
            recordId={recordId}
            rows={rows}
            usedId={used.version.id}
            height={columnHeight}
            onHover={handleHover}
            onHoverEnd={handleHoverEnd}
            onSelect={handleSelect}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
