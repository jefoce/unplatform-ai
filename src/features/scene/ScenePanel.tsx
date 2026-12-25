'use client'

import type { ComponentType } from 'react'

import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { AddPanel } from './AddPanel'
import { CameraPanel } from './CameraPanel'
import { EditPanel } from './EditPanel'
import { FacePanel } from './FacePanel'
import { PosePanel } from './PosePanel'
import { openTab } from './scene-actions'
import { type PanelTab, useSceneStore } from './scene-store'

const TABS: SegmentedOption<PanelTab>[] = [
  { value: 'add', label: 'Add' },
  { value: 'edit', label: 'Edit' },
  { value: 'pose', label: 'Pose' },
  { value: 'face', label: 'Face' },
  { value: 'camera', label: 'Camera' },
]

const PANELS = {
  add: AddPanel,
  edit: EditPanel,
  pose: PosePanel,
  face: FacePanel,
  camera: CameraPanel,
} satisfies Record<PanelTab, ComponentType>

/** Tab bar over one flat scrolling panel, the same as the right column of the video editor. */
export function ScenePanel() {
  const active = useSceneStore((state) => {
    return state.tab
  })

  const Panel = PANELS[active]

  return (
    <div
      data-scene-panel
      className="flex min-h-0 flex-1 flex-col gap-2 max-compact:h-96 max-compact:flex-none"
    >
      <SegmentedControl
        label="Scene tools"
        size="sm"
        className="shrink-0"
        options={TABS}
        value={active}
        onChange={openTab}
      />
      <div className="min-h-0 flex-1 overflow-hidden rounded-control border border-line bg-surface-2">
        <div key={active} className="size-full overflow-y-auto overscroll-contain">
          <Panel />
        </div>
      </div>
    </div>
  )
}
