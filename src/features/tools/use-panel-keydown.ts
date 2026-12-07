'use client'

import { type KeyboardEvent, useEffect, useLayoutEffect, useRef } from 'react'

import { handleToolPanelKey } from './tool-panel-keys'

/**
 * Arrow key and Escape handling shared by the tool panels.
 */
export function useToolPanelKeyDown(onClose: () => void, onPrimary: () => void) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    handleToolPanelKey({ event, onClose, onPrimary })
  }
}

/**
 * Escape cancels a running tool panel before the popover dismisses it.
 * The Radix dismiss layer reads Escape in the capture phase, so a bubble
 * handler on the panel never sees a running run to cancel.
 */
export function useEscapeCancel(cancel: () => void, isRunning: boolean): void {
  const cancelRef = useRef(cancel)

  useLayoutEffect(() => {
    cancelRef.current = cancel
  })

  useEffect(() => {
    if (!isRunning) {
      return
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        cancelRef.current()
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [isRunning])
}
