'use client'

import { EditorWorkspace } from '@/features/editor/EditorWorkspace'
import { useProviderReady } from '@/features/generator/use-provider-ready'
import { openSettings } from '@/features/settings/settings-store'
import { IslandTabs } from '@/features/workspace/IslandTabs'

import { TIMELINE_LAYOUT } from './layout'

function handleOpenSettings(): void {
  openSettings()
}

/** Timeline tab. It only runs while it is open, so other tabs pay nothing for it. */
export function EditorTab() {
  const { isKeyMissing } = useProviderReady()
  const settingsLabel = isKeyMissing ? 'Settings, API key missing' : 'Settings'

  return (
    <main className={TIMELINE_LAYOUT} data-landmark="studio-main">
      <EditorWorkspace
        island={
          <IslandTabs
            isKeyMissing={isKeyMissing}
            settingsLabel={settingsLabel}
            hasCredits={false}
            onOpenSettings={handleOpenSettings}
          />
        }
      />
    </main>
  )
}
