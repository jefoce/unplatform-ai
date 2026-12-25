import { create } from 'zustand'

import { type ClipFormat, START_FORMAT } from '@/core/scene/clip'
import { SCENE_TEMPLATES } from '@/core/scene/scene-templates'
import { useSceneBuilderStore } from '@/features/shared/scene-builder-store'

/** What the bar of the 3D tab is set to. */
interface NewSceneState {
  format: ClipFormat
  templateId: string
}

export const useNewSceneStore = create<NewSceneState>(() => {
  return { format: START_FORMAT, templateId: SCENE_TEMPLATES[0]?.id ?? '' }
})

export function changeNewFormat(change: Partial<ClipFormat>): void {
  const { format } = useNewSceneStore.getState()

  useNewSceneStore.setState({ format: { ...format, ...change } })
}

/** Opens the builder with the settings of the bar. */
export function createScene(): void {
  const { format, templateId } = useNewSceneStore.getState()

  useSceneBuilderStore.getState().open({
    purpose: 'library',
    source: { kind: 'new', mode: format.mode, setup: { format, templateId } },
  })
}
