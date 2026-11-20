import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { MASK_SAVE_DEBOUNCE_MS } from '@/core/constants'
import type { MaskSlot } from '@/core/tools/mask/masks'
import { toastError } from '@/lib/notify'

import { createMaskSaveQueue } from './mask-set-save'
import type { MaskSetData } from './use-mask-set-data'

interface UseMaskSetAutoSaveParams {
  data: MaskSetData
  slots: MaskSlot[]
}

export function useMaskSetAutoSave(params: UseMaskSetAutoSaveParams): () => Promise<void> {
  const { data, slots } = params
  const { recordId, versionId, width, height, state } = data
  const saveQueue = useRef(createMaskSaveQueue())
  const saveRef = useRef<() => Promise<void>>(async () => {})
  const autoSaveKey = useRef('')

  const save = useCallback(async () => {
    if (isNil(recordId) || width <= 0 || height <= 0) {
      return
    }

    await saveQueue.current({ recordId, versionId, width, height, slots })
  }, [recordId, versionId, width, height, slots])

  useLayoutEffect(() => {
    saveRef.current = save
  }, [save])

  useEffect(() => {
    if (isNil(recordId) || !state.isReady) {
      return
    }

    if (autoSaveKey.current !== state.key) {
      autoSaveKey.current = state.key

      return
    }

    const timer = setTimeout(() => {
      void saveRef.current().catch((error: unknown) => {
        toastError(error)
      })
    }, MASK_SAVE_DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
    }
  }, [recordId, state.isReady, state.key, slots])

  return save
}
