'use client'

import type { EditorClip, EditorProject } from '@/core/editor/types'

import { LayoutSection } from './LayoutSection'
import { MaskSection } from './MaskSection'
import { MotionSection } from './MotionSection'

interface PictureSectionsProps {
  project: EditorProject
  clip: EditorClip
}

/** Place, mask and movement of a clip that can be seen. A title has nothing to cut. */
export function PictureSections(props: PictureSectionsProps) {
  const { project, clip } = props

  return (
    <>
      <LayoutSection clip={clip} />
      {clip.kind !== 'title' && <MaskSection project={project} clip={clip} />}
      <MotionSection clip={clip} fps={project.fps} />
    </>
  )
}
