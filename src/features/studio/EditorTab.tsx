'use client'

import dynamic from 'next/dynamic'

import { useProviderReady } from '@/features/generator/use-provider-ready'
import { JobsButton } from '@/features/history/list/JobsButton'
import { openSettings } from '@/features/settings/settings-store'
import { IslandTabs } from '@/features/workspace/IslandTabs'

import { TIMELINE_LAYOUT, TIMELINE_TABS } from './layout'

/** The editor is a large part of the app that many sessions never open, so it loads on demand. */
const EditorWorkspace = dynamic(() => {
  return import('@/features/editor/EditorWorkspace').then((module) => {
    return module.EditorWorkspace
  })
})

function handleOpenSettings(): void {
  openSettings()
}

/**
 * Timeline tab. It only runs while it is open, so other tabs pay nothing for it.
 * The tabs are not part of the editor, so they are there at once and never move.
 */
export function EditorTab() {
  const { isKeyMissing } = useProviderReady()
  const settingsLabel = isKeyMissing ? 'Settings, API key missing' : 'Settings'

  return (
    <main className={TIMELINE_LAYOUT} data-landmark="studio-main">
      <EditorWorkspace jobs={<JobsButton className="size-8" />} />
      <div className={TIMELINE_TABS}>
        <IslandTabs
          isPlain
          isKeyMissing={isKeyMissing}
          settingsLabel={settingsLabel}
          onOpenSettings={handleOpenSettings}
        />
      </div>
    </main>
  )
}
