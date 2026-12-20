import { ChevronRight } from 'lucide-react'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'
import { MENU_SURFACE_CLASSES } from '@/ui/menu-surface'
import { usePointerCloseFocus } from '@/ui/use-pointer-close-focus'

import { MENU_ITEM_CLASSES, MoreMenuRow } from './MoreMenuRow'

export interface MenuRow {
  key: string
  label: string
  icon: ReactNode
  onSelect: () => void
  shortcut?: string
  isDisabled?: boolean
  isDestructive?: boolean
  reason?: string | null
}

interface MenuSeparator {
  key: string
  separator: true
}

interface MenuSubmenu {
  key: string
  label: string
  icon: ReactNode
  entries: MenuRow[]
}

export type MenuEntry = MenuRow | MenuSeparator | MenuSubmenu

interface MoreMenuContentProps {
  entries: MenuEntry[]
}

/**
 * Menu items for one record or image output, in display order.
 */
export function MoreMenuContent(props: MoreMenuContentProps) {
  const { handlePointerDown, handleKeyDown, handleCloseAutoFocus } = usePointerCloseFocus()

  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        align="end"
        sideOffset={6}
        onPointerDown={handlePointerDown}
        onPointerDownOutside={handlePointerDown}
        onKeyDown={handleKeyDown}
        onCloseAutoFocus={handleCloseAutoFocus}
        className={cn('z-50 min-w-52 rounded-popover p-2 shadow-menu', MENU_SURFACE_CLASSES)}
      >
        {props.entries.map((entry) => {
          if ('separator' in entry) {
            return (
              <DropdownMenuPrimitive.Separator key={entry.key} className="my-1 h-px bg-divider" />
            )
          }

          if ('entries' in entry) {
            return (
              <DropdownMenuPrimitive.Sub key={entry.key}>
                <DropdownMenuPrimitive.SubTrigger className={MENU_ITEM_CLASSES}>
                  <span className="flex shrink-0 items-center text-fg-2">{entry.icon}</span>
                  {entry.label}
                  <ChevronRight size={14} aria-hidden className="ml-auto text-fg-3" />
                </DropdownMenuPrimitive.SubTrigger>
                <DropdownMenuPrimitive.Portal>
                  <DropdownMenuPrimitive.SubContent className="z-50 min-w-44 rounded-popover glass p-2 shadow-menu glass-menu">
                    {entry.entries.map((row) => {
                      return (
                        <MoreMenuRow
                          key={row.key}
                          icon={row.icon}
                          shortcut={row.shortcut}
                          disabled={row.isDisabled}
                          destructive={row.isDestructive}
                          reason={row.reason}
                          onSelect={row.onSelect}
                        >
                          {row.label}
                        </MoreMenuRow>
                      )
                    })}
                  </DropdownMenuPrimitive.SubContent>
                </DropdownMenuPrimitive.Portal>
              </DropdownMenuPrimitive.Sub>
            )
          }

          return (
            <MoreMenuRow
              key={entry.key}
              icon={entry.icon}
              shortcut={entry.shortcut}
              disabled={entry.isDisabled}
              destructive={entry.isDestructive}
              reason={entry.reason}
              onSelect={entry.onSelect}
            >
              {entry.label}
            </MoreMenuRow>
          )
        })}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  )
}
