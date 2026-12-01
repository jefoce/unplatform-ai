'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { refVersionRows } from './reference-versions'
import { ReferenceVersionPreview } from './ReferenceVersionPreview'
import { ReferenceVersionRow } from './ReferenceVersionRow'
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

  if (versionCount < 2 || isNil(stack) || stack.versions.length < 2) {
    return null
  }

  const rows = refVersionRows(stack, selectedVersionId)
  const used = rows[0]

  if (isNil(used)) {
    return null
  }

  const hovered = rows.find((row) => {
    return row.version.id === hoveredId
  })

  const handleOpenChange = (isNextOpen: boolean): void => {
    setIsOpen(isNextOpen)

    if (!isNextOpen) {
      setHoveredId(null)
    }
  }

  const handleHover = (version: EditVersion): void => {
    setHoveredId(version.id)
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

      <PopoverContent side="top" align="end" sideOffset={6} className="w-auto max-w-none p-1.5">
        <div className="flex items-start gap-2">
          <ReferenceVersionPreview recordId={recordId} version={(hovered ?? used).version} />

          <div className="flex max-h-80 w-56 flex-col gap-0.5 overflow-y-auto pr-0.5">
            {rows.map((row) => {
              return (
                <ReferenceVersionRow
                  key={row.version.id}
                  recordId={recordId}
                  row={row}
                  isUsed={row.version.id === used.version.id}
                  onHover={handleHover}
                  onSelect={handleSelect}
                />
              )
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
