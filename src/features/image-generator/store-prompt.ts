import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import type { MaskDoc } from '@/core/mask/areas'

import { syncMaskDocPrompt } from './mask-prompt'
import { currentImagePreset } from './preset'

interface PromptMaskState {
  presetId: string
  maskDoc: MaskDoc | null
  uploadsById: UploadsById
}

interface PromptMaskPatch {
  prompt: string
  maskDoc?: MaskDoc
}

interface PromptMaskParams {
  state: PromptMaskState
  prompt: string
}

interface PromptStoreState extends PromptMaskState {
  prompt: string
}

interface PromptAction {
  setPrompt: (prompt: string) => void
}

/**
 * Prompt edit plus the area body sync for an active mask draft.
 */
export function promptMaskPatch(params: PromptMaskParams): PromptMaskPatch {
  const { state, prompt } = params

  if (isNil(state.maskDoc)) {
    return { prompt }
  }

  const maskDoc = syncMaskDocPrompt({
    preset: currentImagePreset(state.presetId),
    doc: state.maskDoc,
    uploads: state.uploadsById,
    prompt,
  })

  if (maskDoc === state.maskDoc) {
    return { prompt }
  }

  return { prompt, maskDoc }
}

/**
 * Prompt action that keeps area bodies in sync with the prompt bar.
 */
export function createPromptAction<TState extends PromptStoreState>(
  set: (updater: (state: TState) => PromptMaskPatch) => void,
): PromptAction {
  return {
    setPrompt: (prompt) => {
      set((state) => {
        return promptMaskPatch({ state, prompt })
      })
    },
  }
}
