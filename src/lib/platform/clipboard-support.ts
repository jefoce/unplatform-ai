import { isFunction } from 'lodash-es'

import type { ClipboardOs, ClipboardSupport } from '@/core/clipboard'

function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

function detectOs(): ClipboardOs {
  if (typeof navigator === 'undefined') {
    return 'other'
  }

  const agent = navigator.userAgent

  if (/Macintosh|Mac OS/i.test(agent)) {
    return 'macos'
  }

  if (/Windows/i.test(agent)) {
    return 'windows'
  }

  if (/Linux|X11/i.test(agent)) {
    return 'linux'
  }

  return 'other'
}

/**
 * True when the browser exposes the asynchronous image clipboard APIs.
 */
export function canWriteBrowserClipboard(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    isFunction(navigator.clipboard?.write) &&
    typeof ClipboardItem !== 'undefined'
  )
}

/**
 * Copy capabilities of the current surface, chosen by the platform bridge.
 */
export function clipboardSupport(): ClipboardSupport {
  const os = detectOs()

  if (!isDesktop()) {
    return {
      surface: 'browser',
      os,
      canCopyImage: canWriteBrowserClipboard(),
      canCopyFile: false,
    }
  }

  return { surface: 'desktop', os, canCopyImage: true, canCopyFile: true }
}
