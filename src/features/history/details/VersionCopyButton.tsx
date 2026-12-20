'use client'

import { isNil } from 'lodash-es'
import { Copy } from 'lucide-react'
import type { MouseEvent } from 'react'

import { type ClipboardKind, clipboardMenuItem } from '@/core/clipboard'
import type { EditTreeRow } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { clipboardSupport } from '@/lib/platform/clipboard-support'
import { Tooltip } from '@/ui/Tooltip'

interface VersionCopyButtonProps {
  row: EditTreeRow
  recordKind: RecordKind
  onCopy: (version: EditVersion) => void
}

/**
 * Copy control over a completed version thumbnail. Visible on row hover or keyboard focus.
 */
export function VersionCopyButton(props: VersionCopyButtonProps) {
  const { row, recordKind } = props
  const { version } = row
  const kind: ClipboardKind = recordKind === 'video' ? 'video' : 'image'

  const entry = clipboardMenuItem({
    kind,
    isCompleted: version.status === 'completed',
    support: clipboardSupport(),
  })

  if (isNil(entry)) {
    return null
  }

  const positionClass = row.isChild ? 'left-7' : 'left-0'

  const handleCopy = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    props.onCopy(version)
  }

  return (
    <Tooltip content="Copy to clipboard">
      <button
        type="button"
        aria-label="Copy to clipboard"
        onClick={handleCopy}
        className={cn(
          'pointer-events-none absolute top-1/2 z-10 flex size-7 -translate-y-1/2 items-center justify-center rounded-chip bg-scrim/70 text-fg opacity-0 transition-opacity',
          positionClass,
          'group-hover/row:pointer-events-auto group-hover/row:opacity-100',
          'group-has-focus-visible/row:pointer-events-auto group-has-focus-visible/row:opacity-100',
          'focus-visible:pointer-events-auto focus-visible:opacity-100',
        )}
      >
        <Copy size={14} aria-hidden />
      </button>
    </Tooltip>
  )
}
