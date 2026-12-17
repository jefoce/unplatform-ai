'use client'

import { useState } from 'react'

interface FocusState {
  sourceKey: string
  value: number
  isAuto: boolean
}

interface UseBlurFocusParams {
  sourceKey: string
  fallback: number
}

/**
 * Focus slider state. Auto sends no focus and lets the server pick.
 */
export function useBlurFocus(params: UseBlurFocusParams) {
  const { sourceKey, fallback } = params
  const [state, setState] = useState<FocusState>({ sourceKey, value: fallback, isAuto: true })

  if (state.sourceKey !== sourceKey) {
    setState({ sourceKey, value: fallback, isAuto: true })
  }

  const setFocus = (value: number) => {
    setState({ sourceKey, value, isAuto: false })
  }

  const setAutoFocus = () => {
    setState({ sourceKey, value: fallback, isAuto: true })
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
