'use client'

import { useSelectedClip } from '../editor-store'
import { SplitSection } from '../local-models/SplitSection'
import { PanelHint } from '../panel/PanelHint'
import { ClipToolForm } from './ClipToolForm'
import { isToolClip } from './run-clip-tool'

/** Tools of the Image and Video tabs, and the ones for sound, for the selected clip. */
export function ToolsPanel() {
  const clip = useSelectedClip()

  if (clip?.kind === 'audio') {
    return <SplitSection clip={clip} />
  }

  if (!isToolClip(clip)) {
    return <PanelHint text="Select a video, image or sound clip to see its tools" />
  }

  // Tools and their models differ by kind, so a picked one must not carry over.
  return <ClipToolForm key={clip.kind} clip={clip} />
}
