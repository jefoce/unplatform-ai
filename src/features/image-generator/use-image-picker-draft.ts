'use client'

import { useShallow } from 'zustand/react/shallow'

import type { PickerDraft } from '@/features/generator/model/use-model-picker'

import { useImageGeneratorStore } from './store'

/**
 * Image draft values the model picker shows and remembers.
 */
export function useImagePickerDraft(): PickerDraft {
  return useImageGeneratorStore(
    useShallow((state) => {
      return {
        presetId: state.presetId,
        setPreset: state.setPreset,
        rememberModel: state.rememberModel,
        savedTitle: state.modelTitle,
        savedBadge: state.modelBadge,
        savedIcon: state.modelIcon,
        aspectRatio: null,
      }
    }),
  )
}
