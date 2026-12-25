'use client'

import { useCallback } from 'react'
import { compact, isEmpty, isNil, noop, pick } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import type { GeneratorTab } from '@/core/schemas/generation-record'
import type { ClearedDraft } from '@/features/shared/clear-draft'
import { usePromptTouchStore } from '@/features/shared/prompt-touch-store'

import { useGeneratorStore } from '../store/store'
import type { GeneratorDraft } from '../store/store-draft'

interface ClearVideoDraft {
  clear: () => ClearedDraft
  isDisabled: boolean
}

/** Draft fields one mode clears. The prompt is handled on its own. */
const CLEARED_KEYS = {
  frames: ['frames'],
  references: ['references'],
  edit: ['editSource', 'references'],
  unknown: ['references'],
} as const satisfies Record<GeneratorTab, ReadonlyArray<keyof GeneratorDraft>>

const EMPTY_INPUTS = {
  frames: { start: null, end: null },
  references: [],
  editSource: null,
} satisfies Partial<GeneratorDraft>

/** Clears the active video prompt and its inputs, keeping every setting. */
export function useClearVideoDraft(): ClearVideoDraft {
  const { tab, prompt, frames, references, editSource } = useGeneratorStore(
    useShallow((state) => {
      return {
        tab: state.tab,
        prompt: state.prompts[state.tab],
        frames: state.frames,
        references: state.references,
        editSource: state.editSource,
      }
    }),
  )

  let isInputEmpty = isEmpty(references)

  if (tab === 'frames') {
    isInputEmpty = isEmpty(compact(Object.values(frames)))
  }

  if (tab === 'edit') {
    isInputEmpty = isEmpty(references) && isNil(editSource)
  }

  const clear = useCallback((): ClearedDraft => {
    const state = useGeneratorStore.getState()
    const clearedTab = state.tab
    const keys = CLEARED_KEYS[clearedTab]
    const previousPrompt = state.prompts[clearedTab]
    const previousInputs = pick(state, keys)
    const previousUploads = state.uploadsById

    useGeneratorStore.setState({
      ...pick(EMPTY_INPUTS, keys),
      prompts: { ...state.prompts, [clearedTab]: '' },
    })

    usePromptTouchStore.getState().reset(clearedTab)

    const undo = (): void => {
      const current = useGeneratorStore.getState()

      useGeneratorStore.setState({
        ...previousInputs,
        prompts: { ...current.prompts, [clearedTab]: previousPrompt },
        uploadsById: { ...current.uploadsById, ...previousUploads },
      })
    }

    // The video draft keeps no files of its own, so there is nothing to clean up.
    return { undo, finalize: noop }
  }, [])

  return { clear, isDisabled: prompt === '' && isInputEmpty }
}
