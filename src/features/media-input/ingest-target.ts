import { isNil } from 'lodash-es'

import type { KindExtensions } from '@/core/media/media-kinds'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import { getPreset } from '@/core/presets'
import { referenceSlots } from '@/core/prompt-tokens'
import { presetForTab } from '@/core/video-edit/edit-preset'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { useGeneratorStore } from '@/features/generator/store/store'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { currentImagePreset } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { extensionsFromLimits, useMediaPickerStore } from '@/features/media-picker/picker/store'
import { currentWorkspaceTab } from '@/features/shared/use-workspace-tab'

export interface IngestTarget {
  isPicker: boolean
  kinds: readonly MediaKind[]
  extensions: KindExtensions | undefined
}

/**
 * Kinds the active tab can still take.
 */
function allowedKinds(): MediaKind[] {
  const state = useGeneratorStore.getState()

  if (state.tab === 'frames') {
    if (getPreset(state.presetId).frames.audio === true) {
      return ['image', 'audio']
    }

    return ['image']
  }

  const preset = presetForTab(getPreset(state.presetId), state.tab)

  const { counts } = referenceSlots(state.references, (id) => {
    return state.uploadsById[id]?.kind
  })

  return MEDIA_KINDS.filter((kind) => {
    if (state.tab === 'edit' && kind === 'video') {
      return true
    }

    return counts[kind] < preset.references[kind]
  })
}

/**
 * Preset formats for the active model.
 */
function allowedExtensions(): KindExtensions | undefined {
  return extensionsFromLimits(getPreset(useGeneratorStore.getState().presetId).referenceLimits)
}

/**
 * Format filters of the open picker, else of the active tab.
 */
export function ingestTarget(): IngestTarget {
  const request = useMediaPickerStore.getState().request

  if (!isNil(request)) {
    return { isPicker: true, kinds: request.kinds, extensions: request.extensions }
  }

  const tab = currentWorkspaceTab()
  const toolStore = tab === 'image' ? useImageToolModeStore : useVideoToolModeStore

  if (!isNil(toolStore.getState().toolKind)) {
    const kind: MediaKind = tab === 'image' ? 'image' : 'video'

    // Replace accepts any file of the tab's media kind. The model's reference
    // formats belong to model references, not to a tool source.
    return { isPicker: false, kinds: [kind], extensions: undefined }
  }

  if (tab === 'image') {
    const preset = currentImagePreset(useImageGeneratorStore.getState().presetId)

    return {
      isPicker: false,
      kinds: ['image'],
      extensions: extensionsFromLimits(preset.referenceLimits),
    }
  }

  return { isPicker: false, kinds: allowedKinds(), extensions: allowedExtensions() }
}
