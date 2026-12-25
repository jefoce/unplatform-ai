'use client'

import { MANNEQUIN_ID } from '@/core/scene/library'

import { useStageEditor } from './editor-context'
import { NeedsObject } from './NeedsObject'
import { addItem, openTab } from './scene-actions'
import { type PanelTab, useSceneStore } from './scene-store'

export function NeedsMannequin() {
  const editor = useStageEditor()

  const handleAdd = () => {
    const { tab } = useSceneStore.getState()

    addItem(MANNEQUIN_ID, editor?.view.center() ?? [0, 0, 0])
    openTab(tab satisfies PanelTab)
  }

  return (
    <NeedsObject
      text="Only mannequins have a skeleton and a face."
      action="Add a mannequin"
      onAct={handleAdd}
    />
  )
}
