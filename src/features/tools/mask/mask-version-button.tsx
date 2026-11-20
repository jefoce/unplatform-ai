'use client'

import { formatEditVersionLabel } from '@/core/edits/edit-stack-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { thumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'

interface MaskVersionButtonProps {
  version: EditVersion
  number: number
  isSelected: boolean
  onSelect: (versionId: string) => void
}

/**
 * One version thumbnail in the mask editor strip.
 */
export function MaskVersionButton(props: MaskVersionButtonProps) {
  const { version, number, isSelected } = props

  const handleSelect = () => {
    props.onSelect(version.id)
  }

  const selectedClass = isSelected
    ? 'border-accent bg-hover'
    : 'border-line bg-page-2 hover:border-line-strong hover:bg-hover'

  return (
    <button
      type="button"
      onClick={handleSelect}
      aria-pressed={isSelected}
      className={cn(
        'flex w-28 shrink-0 flex-col gap-1 rounded-lg border p-1 text-left transition',
        selectedClass,
      )}
    >
      <RetryImage
        src={thumbUrl({ ref: version.file, w: 128 })}
        alt=""
        className="h-12 w-full rounded-md object-cover"
      />
      <span className="truncate text-xxs text-fg-2">
        {formatEditVersionLabel({ number, tool: version.label })}
      </span>
    </button>
  )
}
