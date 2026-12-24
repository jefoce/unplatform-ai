import type { UploadItem } from '@/core/schemas/upload-item'

import {
  closeMediaPicker,
  outputKey,
  type PickerOutputCandidate,
  type PickerPickMode,
  type PickResult,
  useMediaPickerStore,
} from './store'

/**
 * True while the picker that was open at the call is still the open one.
 * Work that finishes after Escape or in another picker must not touch either.
 */
export type IsPickerCurrent = () => boolean

export function pickerGuard(): IsPickerCurrent {
  const opened = useMediaPickerStore.getState().request

  return () => {
    return useMediaPickerStore.getState().request === opened
  }
}

/**
 * Closes the picker after a pick, unless the pick was refused.
 * A pending pick keeps it open and later closes only its own picker.
 */
export function finishPick(result: PickResult): void {
  if (!(result instanceof Promise)) {
    if (result !== false) {
      closeMediaPicker()
    }

    return
  }

  const isCurrent = pickerGuard()

  void result.then((didPick) => {
    if (didPick && isCurrent()) {
      closeMediaPicker()
    }
  })
}

export function pickUpload(mode: PickerPickMode, item: UploadItem): void {
  finishPick(mode.onPick(item))
}

const pendingOutputs = new Set<string>()

/**
 * Runs one link per output, version and picker. A second click while it is pending does nothing.
 */
export async function runOutputOnce(
  candidate: PickerOutputCandidate,
  action: (isCurrent: IsPickerCurrent) => Promise<boolean>,
): Promise<boolean> {
  const request = useMediaPickerStore.getState().request
  const key = `${request?.id ?? 'embedded'}:${outputKey(candidate)}`

  if (pendingOutputs.has(key)) {
    return false
  }

  pendingOutputs.add(key)

  try {
    return await action(pickerGuard())
  } finally {
    pendingOutputs.delete(key)
  }
}
