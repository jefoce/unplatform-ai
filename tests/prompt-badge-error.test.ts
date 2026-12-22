// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { usePromptBadgeError } from '@/features/shared/use-prompt-badge-error'

interface HookProps {
  error: string | undefined
  prompt: string
  scopeKey: string
}

describe('usePromptBadgeError', () => {
  it('hides the missing prompt badge until the prompt is touched', () => {
    const { result, rerender } = renderHook(
      (props: HookProps) => {
        return usePromptBadgeError(props)
      },
      {
        initialProps: { error: 'Prompt is required', prompt: '', scopeKey: 'image' },
      },
    )

    expect(result.current.shownError).toBeUndefined()

    rerender({ error: 'Prompt is required', prompt: 'a cat', scopeKey: 'image' })
    expect(result.current.shownError).toBeUndefined()

    rerender({ error: 'Prompt is required', prompt: '', scopeKey: 'image' })
    expect(result.current.shownError).toBe('Prompt is required')
  })

  it('shows the missing prompt badge after a submit attempt', () => {
    const { result } = renderHook(() => {
      return usePromptBadgeError({ error: 'Prompt is required', prompt: '', scopeKey: 'video' })
    })

    expect(result.current.shownError).toBeUndefined()

    act(() => {
      result.current.markSubmitAttempt()
    })

    expect(result.current.shownError).toBe('Prompt is required')
  })

  it('shows real errors on an untouched form and resets untouched state per scope', () => {
    const { result, rerender } = renderHook(
      (props: HookProps) => {
        return usePromptBadgeError(props)
      },
      {
        initialProps: {
          error: 'Reference 1 is missing. Relink or remove it.',
          prompt: '',
          scopeKey: 'image',
        },
      },
    )

    expect(result.current.shownError).toBe('Reference 1 is missing. Relink or remove it.')

    act(() => {
      result.current.markSubmitAttempt()
    })

    rerender({
      error: 'Prompt is required',
      prompt: '',
      scopeKey: 'references',
    })

    expect(result.current.shownError).toBeUndefined()
  })
})
