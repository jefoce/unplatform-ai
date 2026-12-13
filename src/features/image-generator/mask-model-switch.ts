import type { ImagePreset } from '@/core/presets/image/types'
import { modelSwitchNotice } from '@/core/presets/reuse-notice'
import { showReuseSwap } from '@/features/shared/reuse-swap'

import { useImageGeneratorStore } from './store'

/**
 * Moves the bar to a mask-capable model and offers an undo.
 */
export function switchMaskModelTo(target: ImagePreset): void {
  const store = useImageGeneratorStore.getState()
  const previousId = store.presetId

  if (target.id === previousId) {
    return
  }

  store.setPreset(target.id)

  showReuseSwap({
    draftKey: 'mask-model',
    message: modelSwitchNotice(target.title),
    onUndo: () => {
      useImageGeneratorStore.getState().setPreset(previousId)
    },
  })
}
