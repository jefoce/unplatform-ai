'use client'

import { type ReactNode, useEffect } from 'react'
import { isNil } from 'lodash-es'

import { DriftReport } from './DriftReport'
import { useEditorStore } from './editor-store'
import { EditorStage } from './EditorStage'
import { EditorToolbar } from './EditorToolbar'
import { openFirstProject } from './open-project'
import { OpeningScreen } from './OpeningScreen'
import { EditorPanel } from './panel/EditorPanel'
import { EditorTimeline } from './timeline/EditorTimeline'
import { useAutosave } from './use-autosave'
import { useEditorKeys } from './use-editor-keys'
import { useHandoffs } from './use-handoffs'
import { useMissingCheck } from './use-missing-check'

/** `island` holds tabs and settings, the same piece as on the other tabs. */
interface EditorWorkspaceProps {
  island: ReactNode
}

/** Timeline tab. Player and panel start at the top, tools sit under the player. */
export function EditorWorkspace(props: EditorWorkspaceProps) {
  const project = useEditorStore((state) => {
    return state.project
  })

  useAutosave(project)
  useEditorKeys(true)
  useHandoffs(!isNil(project))
  useMissingCheck()

  useEffect(() => {
    if (isNil(useEditorStore.getState().project)) {
      void openFirstProject()
    }
  }, [])

  if (isNil(project)) {
    return (
      <>
        {props.island}
        <OpeningScreen />
      </>
    )
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 gap-2 max-compact:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <EditorStage key={project.id} island={props.island} project={project} />
          <EditorToolbar />
        </div>
        <EditorPanel />
      </div>
      <EditorTimeline project={project} />
      <DriftReport />
    </>
  )
}
