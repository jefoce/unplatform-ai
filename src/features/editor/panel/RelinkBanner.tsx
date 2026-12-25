'use client'

import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'

import { useEditorStore } from '../editor-store'
import { stopRelink, useMissing } from '../missing-store'

/** Says that a click in the media list now replaces a missing file. */
export function RelinkBanner() {
  const relinking = useMissing((state) => {
    return state.relinking
  })

  const label = useEditorStore((state) => {
    const clip = state.project?.clips.find((entry) => {
      return entry.sourceRef === relinking
    })

    return clip?.label ?? ''
  })

  if (isNil(relinking)) {
    return null
  }

  return (
    <div
      data-relink-banner
      className="flex items-center gap-2 border-b border-line bg-accent/10 px-3 py-2"
    >
      <p className="min-w-0 flex-1 truncate text-xs text-fg" title={label}>
        Pick the new file for {label}
      </p>
      <Button size="sm" variant="ghost" onClick={stopRelink}>
        Cancel
      </Button>
    </div>
  )
}
