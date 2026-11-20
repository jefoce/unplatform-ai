import { isNil } from 'lodash-es'

import {
  applyMaskOperation,
  MASK_FEATHER_STEP_PX,
  MASK_GROW_STEP_PX,
  type MaskOperation,
} from './mask-editor-operations'
import type { MaskHistoryState } from './use-mask-history'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskOperationsParams {
  history: MaskHistoryState
  target: MaskEditorTarget | null
}

export interface MaskOperationsState {
  onOperation: (operation: MaskOperation) => void
  onInvert: () => void
  onGrow: () => void
  onShrink: () => void
  onFeather: () => void
  onClear: () => void
}

export function useMaskOperations(params: UseMaskOperationsParams): MaskOperationsState {
  const { history, target } = params

  const onOperation = (operation: MaskOperation) => {
    if (isNil(history.mask) || isNil(target)) {
      return
    }

    history.commit(
      applyMaskOperation({
        operation,
        mask: history.mask,
        width: target.width,
        height: target.height,
        growPx: MASK_GROW_STEP_PX,
        featherPx: MASK_FEATHER_STEP_PX,
      }),
    )
  }

  const onInvert = () => {
    onOperation('invert')
  }

  const onGrow = () => {
    onOperation('grow')
  }

  const onShrink = () => {
    onOperation('shrink')
  }

  const onFeather = () => {
    onOperation('feather')
  }

  const onClear = () => {
    onOperation('clear')
  }

  return { onOperation, onInvert, onGrow, onShrink, onFeather, onClear }
}
