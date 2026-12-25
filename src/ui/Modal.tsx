'use client'

import { type ReactNode, useRef } from 'react'
import { X } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { cn } from '@/lib/cn'
import { usePixelSnap } from '@/lib/use-pixel-snap'

import { MENU_SURFACE_CLASSES } from './menu-surface'

interface ModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode

  /** Size, padding and background only. Never position classes. */
  className?: string
  backdropClassName?: string
  hideOverlay?: boolean

  /** Round close control in the top-right corner. */
  showClose?: boolean

  /**
   * Keeps docked panels open while this dialog is used.
   */
  keepPanels?: boolean

  /**
   * Only Escape and the close control leave. For editors that open pickers over themselves,
   * where a click in the picker would count as a click outside.
   */
  ignoreOutside?: boolean
  onOpenAutoFocus?: (event: Event) => void
  label: string
}

function preventClose(event: Event): void {
  event.preventDefault()
}

/** Centered modal dialog with Esc and overlay-click close. */
export function Modal(props: ModalProps) {
  const {
    open: isOpen,
    children,
    className,
    backdropClassName,
    hideOverlay: shouldHideOverlay,
    showClose: shouldShowClose,
    keepPanels: shouldKeepPanels,
    ignoreOutside: shouldIgnoreOutside,
    label,
  } = props

  const closeRef = useRef<HTMLButtonElement>(null)

  usePixelSnap(closeRef, shouldShowClose === true)

  const handleInteractOutside = shouldIgnoreOutside === true ? preventClose : undefined
  const keepPanelsValue = shouldKeepPanels === true ? '' : undefined

  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={props.onOpenChange}>
      <DialogPrimitive.Portal>
        {shouldHideOverlay !== true && (
          <DialogPrimitive.Overlay
            data-keep-panels={keepPanelsValue}
            className={cn('fixed inset-0 z-50 bg-backdrop', backdropClassName)}
          />
        )}
        <DialogPrimitive.Content
          aria-modal="true"
          aria-describedby={undefined}
          data-keep-panels={keepPanelsValue}
          onOpenAutoFocus={props.onOpenAutoFocus}
          onInteractOutside={handleInteractOutside}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(900px,90vw)] -translate-1/2',
            'rounded-panel shadow-float outline-none',
            MENU_SURFACE_CLASSES,
            className,
          )}
        >
          <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
          {shouldShowClose === true && (
            <DialogPrimitive.Close asChild>
              <button
                ref={closeRef}
                type="button"
                aria-label="Close"
                className="absolute top-3 right-3 z-20 flex size-9 items-center justify-center rounded-full glass-control text-fg transition-colors will-change-transform hover:[--glass-control-tint:var(--color-hover-strong)] focus-visible:[--glass-control-tint:var(--color-hover-strong)]"
              >
                <X size={18} aria-hidden />
              </button>
            </DialogPrimitive.Close>
          )}
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
