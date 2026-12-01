'use client'

import { Settings } from 'lucide-react'

import { isOneOf } from '@/core/guards'
import { CreditsBadge } from '@/features/generator/credits/CreditsBadge'
import {
  setWorkspaceTab,
  useWorkspaceTab,
  WORKSPACE_TAB_OPTIONS,
  WORKSPACE_TABS,
} from '@/features/shared/use-workspace-tab'
import { cn } from '@/lib/cn'
import { SegmentedControl } from '@/ui/SegmentedControl'

interface IslandTabsProps {
  isKeyMissing: boolean
  settingsLabel: string
  onOpenSettings: () => void
}

const SURFACE_CLASSES =
  'flex h-12 items-center rounded-2xl border border-line-strong glass px-2 shadow-toolbar linux:bg-page-2'

function handleTab(value: string): void {
  if (isOneOf(WORKSPACE_TABS, value)) {
    setWorkspaceTab(value)
  }
}

/**
 * Workspace tabs, settings and credits in the island's first glass surface.
 */
export function IslandTabs(props: IslandTabsProps) {
  const { isKeyMissing, settingsLabel } = props
  const tab = useWorkspaceTab()

  return (
    <div className="relative flex w-80 shrink-0">
      <span aria-hidden className="absolute inset-0 rounded-2xl bg-solid-overlay" />
      <div
        className={cn(SURFACE_CLASSES, 'relative w-full items-center justify-between')}
        data-landmark="island-tabs"
        data-glass-refract
      >
        <SegmentedControl
          options={WORKSPACE_TAB_OPTIONS}
          value={tab}
          onChange={handleTab}
          size="sm"
          className="ml-1 w-36"
        />
        <div data-header-actions="" className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={settingsLabel}
            data-landmark="island-settings"
            onClick={props.onOpenSettings}
            className="relative inline-flex size-7 items-center justify-center rounded-lg glass-control text-fg-2 hover:bg-hover hover:text-fg focus-visible:bg-hover focus-visible:text-fg"
          >
            <Settings size={14} aria-hidden />
            {isKeyMissing && (
              <span
                data-key-missing
                aria-hidden
                className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-danger"
              />
            )}
          </button>
          <CreditsBadge />
        </div>
      </div>
    </div>
  )
}
