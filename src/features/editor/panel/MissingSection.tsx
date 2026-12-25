'use client'

import { FileQuestion, Link2 } from 'lucide-react'

import type { EditorClip } from '@/core/editor/types'
import { Button } from '@/ui/Button'

import { startRelink, useIsMissing } from '../missing-store'

interface MissingSectionProps {
  clip: EditorClip
}

/** Shown for a clip whose file is gone, with the way to bring it back. */
export function MissingSection(props: MissingSectionProps) {
  const { clip } = props
  const isMissing = useIsMissing(clip)

  if (!isMissing) {
    return null
  }

  const handleRelink = () => {
    startRelink(clip.sourceRef)
  }

  return (
    <div data-missing className="flex flex-col gap-2 border-b border-line bg-danger/10 p-3">
      <p className="flex items-start gap-2 text-xs text-fg">
        <FileQuestion size={14} className="mt-px shrink-0 text-danger" aria-hidden />
        <span className="min-w-0 wrap-break-word">
          The file {clip.label} is gone. Export waits until it is relinked or the clip is removed
        </span>
      </p>
      <Button onClick={handleRelink} data-relink>
        <Link2 size={14} aria-hidden />
        Pick another file
      </Button>
    </div>
  )
}
