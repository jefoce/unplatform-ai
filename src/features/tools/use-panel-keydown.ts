'use client'

import type { KeyboardEvent } from 'react'

import { handleToolPanelKey } from './tool-panel-keys'

/**
 * Arrow key and Escape handling shared by the tool panels.
 */
export function useToolPanelKeyDown(onClose: () => void, onPrimary: () => void) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    handleToolPanelKey({ event, onClose, onPrimary })
  }
}
