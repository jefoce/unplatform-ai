import { isNil } from 'lodash-es'

import { regionsFromCount } from '@/core/mask/regions'
import { CLEAR_UNDO_MS, type ClearDraftUndo } from '@/features/generator/prompt/ClearDraftButton'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import { discardMaskFiles } from './mask-doc'
import { useImageGeneratorStore } from './store'

type TimeoutId = ReturnType<typeof setTimeout>

let pendingDiscard: TimeoutId | null = null

function cancelDiscard(): void {
  if (isNil(pendingDiscard)) {
    return
  }

  clearTimeout(pendingDiscard)
  pendingDiscard = null
}

/**
 * Clears the prompt, references and mask mode in one step.
 * The mask files stay until the undo window ends, so Undo brings every area back.
 */
export function clearImageDraft(): ClearDraftUndo {
  const state = useImageGeneratorStore.getState()

  const previous = {
    prompt: state.prompt,
    references: [...state.references],
    uploadsById: state.uploadsById,
    maskPrimaryImageId: state.maskPrimaryImageId,
    maskSourceRecordId: state.maskSourceRecordId,
    maskDoc: state.maskDoc,
    masks: [...state.masks],
    maskSavedPrompt: state.maskSavedPrompt,
  }

  const previousRegions = useMaskRegionsStore.getState().regions
  const clearedDoc = state.maskDoc

  cancelDiscard()

  pendingDiscard = setTimeout(() => {
    discardMaskFiles(clearedDoc)
    pendingDiscard = null
  }, CLEAR_UNDO_MS)

  useImageGeneratorStore.setState({
    prompt: '',
    references: [],
    maskPrimaryImageId: null,
    maskSourceRecordId: null,
    maskDoc: null,
    masks: [],
    maskSavedPrompt: null,
  })

  useMaskRegionsStore.setState({ regions: regionsFromCount(1) })

  return () => {
    cancelDiscard()
    const current = useImageGeneratorStore.getState()

    useImageGeneratorStore.setState({
      prompt: previous.prompt,
      references: previous.references,
      uploadsById: { ...current.uploadsById, ...previous.uploadsById },
      maskPrimaryImageId: previous.maskPrimaryImageId,
      maskSourceRecordId: previous.maskSourceRecordId,
      maskDoc: previous.maskDoc,
      masks: previous.masks,
      maskSavedPrompt: previous.maskSavedPrompt,
    })

    useMaskRegionsStore.setState({ regions: previousRegions })
  }
}
