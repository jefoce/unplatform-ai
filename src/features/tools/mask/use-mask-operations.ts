import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import {
  applyMaskOperation,
  MASK_FEATHER_STEP_PX,
  MASK_GROW_STEP_PX,
  type MaskOperation,
} from './mask-editor-operations'
import { isHeavyMaskOperation, runHeavyMaskOperation } from './mask-op-worker'
import type { MaskHistoryState } from './use-mask-history'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskOperationsParams {
  history: MaskHistoryState
  target: MaskEditorTarget | null
  activeAreaId: string | null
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
  const { history, target, activeAreaId } = params
  const activeAreaIdRef = useRef(activeAreaId)

  useEffect(() => {
    activeAreaIdRef.current = activeAreaId
  }, [activeAreaId])

  const onOperation = (operation: MaskOperation) => {
    if (isNil(history.mask) || isNil(target)) {
      return
    }

    const mask = history.mask
    const { width, height } = target
    const px = operation === 'feather' ? MASK_FEATHER_STEP_PX : MASK_GROW_STEP_PX
    const areaId = activeAreaId

    if (!isHeavyMaskOperation(operation)) {
      history.commit(
        applyMaskOperation({ operation, mask, width, height, growPx: px, featherPx: px }),
      )

      return
    }

    void runHeavyMaskOperation({ operation, mask, width, height, px })
      .then((next) => {
        if (activeAreaIdRef.current === areaId) {
          history.commit(next)
        }
      })
      .catch(() => {
        if (activeAreaIdRef.current === areaId) {
          history.commit(
            applyMaskOperation({ operation, mask, width, height, growPx: px, featherPx: px }),
          )
        }
      })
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
