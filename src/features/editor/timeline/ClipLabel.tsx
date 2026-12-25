import { isEmpty } from 'lodash-es'
import { Sparkles, Type } from 'lucide-react'

import type { EditorClip } from '@/core/editor/types'

import { clipLabel } from './clip-label'

interface ClipLabelProps {
  clip: EditorClip
}

/** Name of a clip with marks for a look, effects and a changed speed. */
export function ClipLabel(props: ClipLabelProps) {
  const { clip } = props
  const hasLook = clip.look !== 'none' || !isEmpty(clip.effects)

  return (
    <span className="pointer-events-none absolute top-0.5 left-1 flex max-w-full items-center gap-1 rounded-chip bg-scrim/60 px-1 text-xxs text-fg">
      {clip.kind === 'title' && <Type size={9} aria-hidden />}
      {hasLook && <Sparkles size={9} className="shrink-0 text-accent" aria-hidden />}
      <span className="truncate">{clipLabel(clip)}</span>
      {clip.speed !== 1 && <span className="text-info">{clip.speed}x</span>}
    </span>
  )
}
