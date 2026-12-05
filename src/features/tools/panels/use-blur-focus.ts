'use client'

import { useState } from 'react'

const FOCUS_FALLBACK = 50

interface FocusState {
  value: number
  isAuto: boolean
}

/**
 * Focus slider state. Auto sends no focus and lets the server pick.
 */
export function useBlurFocus() {
  const [state, setState] = useState<FocusState>({ value: FOCUS_FALLBACK, isAuto: true })

  const setFocus = (value: number) => {
    setState({ value, isAuto: false })
  }

  const setAutoFocus = () => {
    setState({ value: FOCUS_FALLBACK, isAuto: true })
  }

  let focusRequest: number | null = state.value

  if (state.isAuto) {
    focusRequest = null
  }

  return {
    focus: state.value,
    isAutoFocus: state.isAuto,
    focusRequest,
    setFocus,
    setAutoFocus,
  }
}
