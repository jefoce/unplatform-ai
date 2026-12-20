'use client'

import { useRef } from 'react'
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
import { usePixelSnap } from '@/lib/use-pixel-snap'
import { SegmentedControl } from '@/ui/SegmentedControl'

interface IslandTabsProps {
  isKeyMissing: boolean
  settingsLabel: string
  onOpenSettings: () => void
}

const SURFACE_CLASSES =
  'flex h-12 items-center rounded-card border border-line-strong glass-control px-2 shadow-toolbar'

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
  const headerActionsRef = useRef<HTMLDivElement>(null)
  const tab = useWorkspaceTab()

  usePixelSnap(headerActionsRef)

  return (
    <div className="relative flex w-80 shrink-0">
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
        <div
          ref={headerActionsRef}
          data-header-actions=""
          className="flex items-center gap-1.5 will-change-transform"
        >
          <button
            type="button"
            aria-label={settingsLabel}
            data-landmark="island-settings"
            onClick={props.onOpenSettings}
            className="relative inline-flex size-7 items-center justify-center rounded-control glass-control text-fg-2 hover:bg-hover hover:text-fg focus-visible:bg-hover focus-visible:text-fg"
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
