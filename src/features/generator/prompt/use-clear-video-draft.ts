'use client'

import { useCallback } from 'react'
import { compact, isEmpty, noop } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import type { ClearedDraft } from '@/features/shared/clear-draft'
import { usePromptTouchStore } from '@/features/shared/prompt-touch-store'

import { useGeneratorStore } from '../store/store'

interface ClearVideoDraft {
  clear: () => ClearedDraft
  isDisabled: boolean
}

/** Clears the active video prompt and its inputs, keeping every setting. */
export function useClearVideoDraft(): ClearVideoDraft {
  const { tab, prompt, frames, references } = useGeneratorStore(
    useShallow((state) => {
      return {
        tab: state.tab,
        prompt: state.prompts[state.tab],
        frames: state.frames,
        references: state.references,
      }
    }),
  )

  const isFrames = tab === 'frames'
  let isDisabled = prompt === '' && isEmpty(references)

  if (isFrames) {
    isDisabled = prompt === '' && isEmpty(compact(Object.values(frames)))
  }

  const clear = useCallback((): ClearedDraft => {
    const state = useGeneratorStore.getState()
    const isFramesTab = state.tab === 'frames'
    const previousPrompt = state.prompts[state.tab]
    const previousFrames = { ...state.frames }
    const previousReferences = [...state.references]
    const previousUploads = state.uploadsById

    if (isFramesTab) {
      useGeneratorStore.setState({
        prompts: { ...state.prompts, frames: '' },
        frames: { start: null, end: null },
      })
    } else {
      useGeneratorStore.setState({
        prompts: { ...state.prompts, references: '' },
        references: [],
      })
    }

    usePromptTouchStore.getState().reset(state.tab)

    const undo = (): void => {
      const current = useGeneratorStore.getState()
      const uploadsById = { ...current.uploadsById, ...previousUploads }

      if (isFramesTab) {
        useGeneratorStore.setState({
          prompts: { ...current.prompts, frames: previousPrompt },
          frames: previousFrames,
          uploadsById,
        })

        return
      }

      useGeneratorStore.setState({
        prompts: { ...current.prompts, references: previousPrompt },
        references: previousReferences,
        uploadsById,
      })
    }

    // The video draft keeps no files of its own, so there is nothing to clean up.
    return { undo, finalize: noop }
  }, [])

  return { clear, isDisabled }
}
