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

  /**
   * Without its own surface and credits, for a card that brings a surface. The controls stay on
   * the same spot of the window as on the other tabs.
   */
  isPlain?: boolean
  onOpenSettings: () => void
}

const SURFACE_CLASSES = 'rounded-card border border-line-strong glass-control px-2 shadow-toolbar'

function handleTab(value: string): void {
  if (isOneOf(WORKSPACE_TABS, value)) {
    setWorkspaceTab(value)
  }
}

/**
 * Workspace tabs, settings and credits in the island's first glass surface.
 */
export function IslandTabs(props: IslandTabsProps) {
  const { isKeyMissing, settingsLabel, isPlain = false } = props
  const headerActionsRef = useRef<HTMLDivElement>(null)
  const tab = useWorkspaceTab()

  usePixelSnap(headerActionsRef)

  return (
    <div className={cn('relative flex shrink-0', !isPlain && 'w-80')}>
      <div
        className={cn('relative flex h-12 w-full items-center gap-3', !isPlain && SURFACE_CLASSES)}
        data-landmark="island-tabs"
        data-glass-refract={!isPlain || undefined}
      >
        <SegmentedControl
          options={WORKSPACE_TAB_OPTIONS}
          value={tab}
          onChange={handleTab}
          size="sm"
          className={cn('w-52 shrink-0', !isPlain && 'ml-1')}
        />
        <div
          ref={headerActionsRef}
          data-header-actions=""
          className="flex flex-1 items-center gap-1.5 will-change-transform"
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
          {!isPlain && (
            // The amount grows to the left, so the settings never move.
            <span className="ml-auto flex">
              <CreditsBadge />
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
