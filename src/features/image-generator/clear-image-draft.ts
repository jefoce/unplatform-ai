import { isNil } from 'lodash-es'

import { regionsFromCount } from '@/core/mask/regions'
import { CLEAR_UNDO_MS, type ClearDraftUndo } from '@/features/shared/clear-draft'
import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { usePromptTouchStore } from '@/features/shared/prompt-touch-store'

import { discardMaskFiles } from './mask-doc'
import { maskPromptLines, resetMaskPromptLines, restoreMaskPromptLines } from './mask-prompt'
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
    maskMode: state.maskMode,
    maskSavedPrompt: state.maskSavedPrompt,
  }

  const previousRegions = useMaskRegionsStore.getState().regions
  const previousRefs = [...useMaskRefsStore.getState().items]
  const previousPromptLines = maskPromptLines()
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
    maskMode: undefined,
    masks: [],
    maskSavedPrompt: null,
    uploadsById: {},
  })

  resetMaskPromptLines()
  useMaskRefsStore.setState({ items: [] })
  useMaskRegionsStore.setState({ regions: regionsFromCount(1) })
  usePromptTouchStore.getState().reset('image')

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
      maskMode: previous.maskMode,
      masks: previous.masks,
      maskSavedPrompt: previous.maskSavedPrompt,
    })

    useMaskRegionsStore.setState({ regions: previousRegions })
    useMaskRefsStore.setState({ items: previousRefs })
    restoreMaskPromptLines(previousPromptLines)
  }
}
