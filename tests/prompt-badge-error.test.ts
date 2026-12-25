// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import type { GeneratorTab } from '@/core/schemas/generation-record'
import { useClearVideoDraft } from '@/features/generator/prompt/use-clear-video-draft'
import { useGeneratorStore } from '@/features/generator/store/store'
import type { GeneratorState } from '@/features/generator/store/store-state'
import type { ImageGeneratorState } from '@/features/image-generator/image-store-types'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useClearImageDraft } from '@/features/image-generator/use-clear-image-draft'
import { usePromptBadgeError } from '@/features/shared/use-prompt-badge-error'

interface HookProps {
  error: string | undefined
  prompt: string
  scopeKey: string
}

const noopUndo = (): void => {}

const selectVideoTab = (state: GeneratorState): GeneratorTab => {
  return state.tab
}

const selectVideoPrompt = (state: GeneratorState): string => {
  return state.prompts[state.tab]
}

const selectImagePrompt = (state: ImageGeneratorState): string => {
  return state.prompt
}

beforeEach(() => {
  useGeneratorStore.getState().reset()
  useImageGeneratorStore.setState({ prompt: '', references: [], uploadsById: {} })
})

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

describe('usePromptBadgeError after Clear', () => {
  it('keeps the video badge hidden after Clear and Undo, and shows it after manual delete', () => {
    useGeneratorStore.setState({
      tab: 'references',
      prompts: { frames: '', references: 'a cat', edit: '', unknown: '' },
      references: ['ref-1'],
    })

    const { result } = renderHook(() => {
      const tab = useGeneratorStore(selectVideoTab)
      const prompt = useGeneratorStore(selectVideoPrompt)
      const clear = useClearVideoDraft()
      const badge = usePromptBadgeError({ error: 'Prompt is required', prompt, scopeKey: tab })

      return { clear, badge }
    })

    let undo = noopUndo

    act(() => {
      undo = result.current.clear.clear().undo
    })

    expect(result.current.badge.shownError).toBeUndefined()

    act(() => {
      undo()
    })

    expect(result.current.badge.shownError).toBeUndefined()

    act(() => {
      useGeneratorStore.getState().setPrompt('')
    })

    expect(result.current.badge.shownError).toBe('Prompt is required')
  })

  it('keeps the image badge hidden after Clear and Undo, and shows it after manual delete', () => {
    useImageGeneratorStore.setState({ prompt: 'a cat', references: ['ref-1'] })

    const { result } = renderHook(() => {
      const prompt = useImageGeneratorStore(selectImagePrompt)
      const clear = useClearImageDraft()
      const badge = usePromptBadgeError({ error: 'Prompt is required', prompt, scopeKey: 'image' })

      return { clear, badge }
    })

    let undo = noopUndo

    act(() => {
      undo = result.current.clear.clear().undo
    })

    expect(result.current.badge.shownError).toBeUndefined()

    act(() => {
      undo()
    })

    expect(result.current.badge.shownError).toBeUndefined()

    act(() => {
      useImageGeneratorStore.getState().setPrompt('')
    })

    expect(result.current.badge.shownError).toBe('Prompt is required')
  })
})
