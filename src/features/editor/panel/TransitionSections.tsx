'use client'

import { isNil } from 'lodash-es'

import { nextClip } from '@/core/editor/timeline-math'
import { touchingPrevious } from '@/core/editor/transition-edits'
import type { EditorClip, EditorProject } from '@/core/editor/types'

import { PanelSection } from './PanelSection'
import { TransitionSection } from './TransitionSection'

interface TransitionSectionsProps {
  project: EditorProject
  clip: EditorClip
}

/** Transitions at both ends of a clip, so it does not matter which of the two clips is selected. */
export function TransitionSections(props: TransitionSectionsProps) {
  const { project, clip } = props
  const next = nextClip(project, clip)
  const hasPrevious = !isNil(touchingPrevious(project, clip.id))
  const hasNext = !isNil(next) && !isNil(touchingPrevious(project, next.id))

  if (!hasPrevious && !hasNext) {
    return (
      <PanelSection title="Transition">
        <p className="text-xs text-fg-3">Place this clip right next to another one</p>
      </PanelSection>
    )
  }

  return (
    <>
      {hasPrevious && <TransitionSection title="Transition in" project={project} clip={clip} />}
      {hasNext && <TransitionSection title="Transition out" project={project} clip={next} />}
    </>
  )
}
