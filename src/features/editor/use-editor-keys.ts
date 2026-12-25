'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import {
  copySelected,
  cutSelected,
  deleteSelected,
  duplicateSelected,
  pasteCopied,
  selectAll,
  splitAtPlayhead,
  stepFrames,
  trimToPlayhead,
} from './editor-commands'
import { useEditorStore } from './editor-store'
import { seekTo, togglePlay } from './playback-store'

/** Fields, sliders, and everything inside a dialog or popover keep their own keys. */
const TYPING_SELECTOR =
  'input, textarea, [contenteditable="true"], [role="slider"], [role="dialog"], [data-radix-popper-content-wrapper]'

/** Key names carry the modifiers in a fixed order: mod, shift, key. */
const COMMANDS: Record<string, () => void> = {
  ' ': togglePlay,
  s: splitAtPlayhead,
  'mod+b': splitAtPlayhead,
  q: () => {
    trimToPlayhead('start')
  },
  w: () => {
    trimToPlayhead('end')
  },
  delete: () => {
    deleteSelected(false)
  },
  backspace: () => {
    deleteSelected(false)
  },
  'shift+delete': () => {
    deleteSelected(true)
  },
  'shift+backspace': () => {
    deleteSelected(true)
  },
  'mod+d': duplicateSelected,
  'mod+c': copySelected,
  'mod+x': cutSelected,
  'mod+v': pasteCopied,
  'mod+a': selectAll,
  home: () => {
    seekTo(0)
  },
  arrowleft: () => {
    stepFrames(-1)
  },
  arrowright: () => {
    stepFrames(1)
  },
  'shift+arrowleft': () => {
    stepFrames(-10)
  },
  'shift+arrowright': () => {
    stepFrames(10)
  },
  'mod+z': () => {
    useEditorStore.getState().undo()
  },
  'mod+shift+z': () => {
    useEditorStore.getState().redo()
  },
  n: () => {
    useEditorStore.getState().toggleSnapping()
  },
  escape: () => {
    useEditorStore.getState().select(null)
  },
}

function keyName(event: KeyboardEvent): string {
  const hasMod = event.metaKey || event.ctrlKey
  const mod = hasMod ? 'mod+' : ''
  const shift = event.shiftKey ? 'shift+' : ''

  return `${mod}${shift}${event.key.toLowerCase()}`
}

function isBusyTarget(event: KeyboardEvent): boolean {
  const { target } = event

  return target instanceof HTMLElement && Boolean(target.closest(TYPING_SELECTOR))
}

/** Editor shortcuts, off while another tab is shown. */
export function useEditorKeys(isActive: boolean): void {
  useEffect(() => {
    if (!isActive) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      const command = COMMANDS[keyName(event)]

      // Text picked on the page keeps its own copy.
      const isCopyingText = event.key === 'c' && document.getSelection()?.isCollapsed === false

      if (isNil(command) || isBusyTarget(event) || isCopyingText) {
        return
      }

      event.preventDefault()
      command()
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isActive])
}
