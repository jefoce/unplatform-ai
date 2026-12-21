'use client'

import { type KeyboardEvent as ReactKeyboardEvent, useRef } from 'react'

let isLastInputPointer = false

if (typeof window !== 'undefined') {
  const markPointer = (): void => {
    isLastInputPointer = true
  }

  const markKeyboard = (): void => {
    isLastInputPointer = false
  }

  window.addEventListener('pointerdown', markPointer, { capture: true, passive: true })
  window.addEventListener('mousedown', markPointer, { capture: true, passive: true })
  window.addEventListener('keydown', markKeyboard, { capture: true })
}

interface PointerCloseFocus {
  handleOpenAutoFocus: () => void
  handlePointerDown: () => void
  handleKeyDown: (event: ReactKeyboardEvent) => void
  handleCloseAutoFocus: (event: Event) => void
}

/**
 * Returns focus to the trigger on keyboard close and keeps it put after a pointer open or close.
 */
export function usePointerCloseFocus(): PointerCloseFocus {
  const isPointerOpen = useRef(false)
  const isPointerClose = useRef(false)

  const handleOpenAutoFocus = (): void => {
    isPointerOpen.current = isLastInputPointer
    isPointerClose.current = false
  }

  const handlePointerDown = (): void => {
    isPointerClose.current = true
  }

  const handleKeyDown = (event: ReactKeyboardEvent): void => {
    if (event.key !== 'Escape') {
      isPointerOpen.current = false
    }

    isPointerClose.current = false
  }

  const handleCloseAutoFocus = (event: Event): void => {
    const isPointer = isPointerClose.current || isPointerOpen.current

    isPointerClose.current = false
    isPointerOpen.current = false

    if (!isPointer) {
      return
    }

    event.preventDefault()
  }

  return { handleOpenAutoFocus, handlePointerDown, handleKeyDown, handleCloseAutoFocus }
}
