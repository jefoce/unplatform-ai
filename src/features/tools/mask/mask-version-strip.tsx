'use client'

import type { EditVersion } from '@/core/schemas/edit-stack'

import { MaskVersionButton } from './mask-version-button'

interface MaskVersionStripProps {
  versions: EditVersion[]
  selectedId: string | null
  onSelect: (versionId: string) => void
}

/**
 * Horizontal version strip shown in edit mode.
 */
export function MaskVersionStrip(props: MaskVersionStripProps) {
  const { versions, selectedId } = props

  if (versions.length === 0) {
    return (
      <div
        data-mask-version-strip
        className="flex shrink-0 items-center rounded-xl border border-line bg-page-2/95 px-3 py-2 text-xxs text-fg-3"
      >
        Original output
      </div>
    )
  }

  return (
    <div
      data-mask-version-strip
      className="flex shrink-0 gap-2 overflow-x-auto rounded-xl border border-line bg-page-2/95 p-2"
    >
      {versions.map((version, index) => {
        return (
          <MaskVersionButton
            key={version.id}
            version={version}
            number={index + 1}
            isSelected={version.id === selectedId}
            onSelect={props.onSelect}
          />
        )
      })}
    </div>
  )
}
