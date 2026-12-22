'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { isEmpty, isString } from 'lodash-es'

import type { ErrorIndicatorMessage } from './ErrorIndicatorRow'
import { usePromptTouchStore } from './prompt-touch-store'

const PROMPT_REQUIRED = 'Prompt is required'

interface PromptBadgeErrorParams {
  error: ErrorIndicatorMessage | undefined
  prompt: string
  scopeKey: string
}

interface PromptBadgeError {
  shownError: ErrorIndicatorMessage | undefined
  markSubmitAttempt: () => void
}

/**
 * Keeps the missing prompt badge off an untouched form. A submit attempt,
 * typing then clearing, or a real error shows it.
 */
export function usePromptBadgeError(params: PromptBadgeErrorParams): PromptBadgeError {
  const { error, prompt, scopeKey } = params
  const hasTyped = useRef(!isEmpty(prompt))
  const scope = useRef(scopeKey)

  const epoch = usePromptTouchStore((state) => {
    return state.epochs[scopeKey] ?? 0
  })

  const epochRef = useRef(epoch)
  const [isTouched, setIsTouched] = useState(false)

  useEffect(() => {
    if (scope.current !== scopeKey) {
      scope.current = scopeKey
      epochRef.current = epoch
      hasTyped.current = !isEmpty(prompt)
      setIsTouched(false)

      return
    }

    if (epochRef.current !== epoch) {
      epochRef.current = epoch
      hasTyped.current = false
      setIsTouched(false)

      return
    }

    if (!isEmpty(prompt)) {
      hasTyped.current = true

      return
    }

    if (hasTyped.current) {
      setIsTouched(true)
    }
  }, [epoch, prompt, scopeKey])

  const markSubmitAttempt = useCallback(() => {
    setIsTouched(true)
  }, [])

  const isUntouchedPromptRequired = !isTouched && isString(error) && error === PROMPT_REQUIRED

  if (isUntouchedPromptRequired) {
    return { shownError: undefined, markSubmitAttempt }
  }

  return { shownError: error, markSubmitAttempt }
}
