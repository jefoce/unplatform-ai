'use client'

import { isNil } from 'lodash-es'

import { useEditorStore, useSelectedClip } from '../editor-store'
import { CaptionSection } from './CaptionSection'
import { FadeSection } from './FadeSection'
import { LayoutSection } from './LayoutSection'
import { MissingSection } from './MissingSection'
import { MotionSection } from './MotionSection'
import { PanelHint } from './PanelHint'
import { PointsBar } from './PointsBar'
import { SoundSection } from './SoundSection'
import { SpeedSection } from './SpeedSection'
import { TitleSection } from './TitleSection'
import { TransitionSections } from './TransitionSections'
import { VersionSection } from './VersionSection'

/** Settings of the selected clip. Only what fits its kind is shown. */
export function ClipPanel() {
  const clip = useSelectedClip()

  const project = useEditorStore((state) => {
    return state.project
  })

  if (isNil(clip) || isNil(project)) {
    return <PanelHint text="Select a clip to change it" />
  }

  const hasPicture = clip.kind !== 'audio'
  const hasSource = clip.kind === 'video' || clip.kind === 'image'
  const hasSpeed = clip.kind === 'video' || clip.kind === 'audio'

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <MissingSection clip={clip} />
      <PointsBar clip={clip} />
      <CaptionSection key={clip.id} clip={clip} />
      <TitleSection clip={clip} />
      {hasSource && <VersionSection clip={clip} />}
      <TransitionSections project={project} clip={clip} />
      {hasPicture && <LayoutSection clip={clip} />}
      {hasPicture && <MotionSection clip={clip} fps={project.fps} />}
      {clip.hasAudio && <SoundSection project={project} clip={clip} />}
      <FadeSection clip={clip} fps={project.fps} />
      {hasSpeed && <SpeedSection clip={clip} />}
    </div>
  )
}
