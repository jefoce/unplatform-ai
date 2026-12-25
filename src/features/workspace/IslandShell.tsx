'use client'

import type { ReactNode } from 'react'

import { useProviderReady } from '@/features/generator/use-provider-ready'
import { useIsFeedScrolled } from '@/features/history/list/feed-scroll'
import { openSettings } from '@/features/settings/settings-store'
import { cn } from '@/lib/cn'

import { IslandTabs } from './IslandTabs'

const ISLAND_CLASSES =
  'pointer-events-auto flex w-full items-center justify-between gap-2 pr-4 transition-opacity duration-200 ease-out'

const REST_CLASSES = 'opacity-100'

const SCROLLED_CLASSES =
  'opacity-10 hover:opacity-100 has-data-[state=open]:opacity-100 has-[[aria-expanded=true]]:opacity-100 has-[:focus-visible]:opacity-100 pointer-coarse:opacity-100'

function handleOpenSettings(): void {
  openSettings()
}

/** `children` are the view controls on the right. */
interface IslandShellProps {
  children: ReactNode
}

/** Glass island over a feed: tabs and account left, view controls right. Fades while scrolled. */
export function IslandShell(props: IslandShellProps) {
  const provider = useProviderReady()
  const isScrolled = useIsFeedScrolled()
  const settingsLabel = provider.isKeyMissing ? 'Settings, API key missing' : 'Settings'
  const opacityClasses = isScrolled ? SCROLLED_CLASSES : REST_CLASSES
  const dataScrolled = isScrolled ? 'true' : 'false'

  return (
    <header
      data-island="true"
      data-scrolled={dataScrolled}
      className={cn(ISLAND_CLASSES, opacityClasses)}
      data-landmark="workspace-island"
    >
      <IslandTabs
        isKeyMissing={provider.isKeyMissing}
        settingsLabel={settingsLabel}
        onOpenSettings={handleOpenSettings}
      />
      {props.children}
    </header>
  )
}
