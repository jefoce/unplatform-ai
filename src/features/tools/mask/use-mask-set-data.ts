import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { MASK_SET_CACHE_LIMIT } from '@/core/constants'
import { blankMask } from '@/core/tools/mask/masks'

import { loadSlotMask, loadStateOf, type MaskLoadState } from './mask-set-load'
import type { MaskHistorySize, MaskHistoryState } from './use-mask-history'
import { useMaskSetStore } from './use-mask-set-store'
import type { MaskEditorTarget } from './use-mask-target'

const MASK_STATE_CACHE = new Map<string, MaskLoadState>()

function cachedState(key: string): MaskLoadState | undefined {
  const found = MASK_STATE_CACHE.get(key)

  if (isNil(found)) {
    return undefined
  }

  return found
}

function cacheState(key: string, state: MaskLoadState): void {
  MASK_STATE_CACHE.delete(key)
  MASK_STATE_CACHE.set(key, state)

  while (MASK_STATE_CACHE.size > MASK_SET_CACHE_LIMIT) {
    const oldest = MASK_STATE_CACHE.keys().next().value

    if (isNil(oldest)) {
      break
    }

    MASK_STATE_CACHE.delete(oldest)
  }
}

interface UseMaskSetDataParams {
  target: MaskEditorTarget | null
  size: MaskHistorySize | null
  history: MaskHistoryState
}

export interface MaskSetData {
  key: string
  state: MaskLoadState
  setState: Dispatch<SetStateAction<MaskLoadState>>
  recordId: string | null
  versionId: string | null
  width: number
  height: number
  activeMask: Uint8Array | null
}

interface MaskEffectsParams {
  state: MaskLoadState
  setState: Dispatch<SetStateAction<MaskLoadState>>
  recordId: string | null
  maskKey: string
  width: number
  height: number
  load: (mask: Uint8Array) => void
}

function useMaskEffects(params: MaskEffectsParams): void {
  const { state, setState, recordId, maskKey, width, height, load } = params

  const selectMask = useMaskSetStore((store) => {
    return store.select
  })

  const loadingKey = useRef('')
  const initializedKey = useRef('')

  useEffect(() => {
    const currentKey = state.key

    if (isNil(recordId) || state.isReady || loadingKey.current === currentKey) {
      return
    }

    loadingKey.current = currentKey
    let didCancel = false
    const slots = loadStateOf({ key: currentKey, maskKey, width, height }).slots

    void Promise.all(
      slots.map((slot) => {
        return loadSlotMask({ slot, width, height, key: currentKey, load, setState })
      }),
    ).then(() => {
      if (didCancel) {
        return
      }

      setState((current) => {
        if (current.key !== currentKey) {
          return current
        }

        return { ...current, isReady: true }
      })
    })

    return () => {
      didCancel = true
    }
  }, [state.key, state.isReady, recordId, maskKey, width, height, load, setState])

  useEffect(() => {
    if (initializedKey.current === state.key) {
      return
    }

    initializedKey.current = state.key
    const first = loadStateOf({ key: state.key, maskKey, width, height }).slots[0]

    if (isNil(first)) {
      selectMask(null)

      return
    }

    selectMask(first.id)
    load(first.mask ?? blankMask(width, height))
  }, [state.key, maskKey, width, height, selectMask, load])
}

interface MaskFrameParams {
  target: MaskEditorTarget | null
  size: MaskHistorySize | null
}

interface MaskFrame {
  key: string
  recordId: string | null
  versionId: string | null
  width: number
  height: number
  maskKey: string
}

interface TargetFrame {
  recordId: string | null
  versionId: string | null
  maskKey: string
}

function targetFrameOf(target: MaskEditorTarget | null): TargetFrame {
  const recordId = target?.recordId ?? null
  const versionId = target?.versionId ?? null
  const maskKey = target?.maskRefs.join('|') ?? ''

  return { recordId, versionId, maskKey }
}

interface SizeFrame {
  width: number
  height: number
}

function sizeFrameOf(size: MaskHistorySize | null): SizeFrame {
  const width = size?.width ?? 0
  const height = size?.height ?? 0

  return { width, height }
}

function maskFrameOf(params: MaskFrameParams): MaskFrame {
  const { target, size } = params
  const { recordId, versionId, maskKey } = targetFrameOf(target)
  const { width, height } = sizeFrameOf(size)
  const key = `${recordId ?? ''}:${versionId ?? ''}:${width}x${height}:${maskKey}`

  return { key, recordId, versionId, width, height, maskKey }
}

export function useMaskSetData(params: UseMaskSetDataParams): MaskSetData {
  const { target, size, history } = params
  const { key, recordId, versionId, width, height, maskKey } = maskFrameOf({ target, size })

  const [state, setState] = useState<MaskLoadState>(() => {
    return loadStateOf({ key, maskKey, width, height })
  })

  if (state.key !== key) {
    setState(cachedState(key) ?? loadStateOf({ key, maskKey, width, height }))
  }

  useEffect(() => {
    cacheState(state.key, state)
  }, [state])

  useMaskEffects({
    state,
    setState,
    recordId,
    maskKey,
    width,
    height,
    load: history.load,
  })

  return {
    key,
    state,
    setState,
    recordId,
    versionId,
    width,
    height,
    activeMask: history.mask,
  }
}
