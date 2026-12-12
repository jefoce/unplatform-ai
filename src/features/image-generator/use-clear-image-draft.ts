'use client'

import { isEmpty } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import type { ClearDraftUndo } from '@/features/generator/prompt/ClearDraftButton'

import { clearImageDraft } from './clear-image-draft'
import { hasMaskDraft } from './mask-doc'
import { useImageGeneratorStore } from './store'

interface ClearImageDraft {
  clear: () => ClearDraftUndo
  isDisabled: boolean
}

/**
 * Clears the image prompt, references and mask mode, keeping every setting.
 */
export function useClearImageDraft(): ClearImageDraft {
  const draft = useImageGeneratorStore(
    useShallow((state) => {
      return {
        prompt: state.prompt,
        references: state.references,
        maskPrimaryImageId: state.maskPrimaryImageId,
        maskDoc: state.maskDoc,
        masks: state.masks,
      }
    }),
  )

  const isDisabled = draft.prompt === '' && isEmpty(draft.references) && !hasMaskDraft(draft)

  return { clear: clearImageDraft, isDisabled }
}
