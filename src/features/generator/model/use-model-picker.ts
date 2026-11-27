'use client'

import { isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import type { CatalogEntry } from '@/core/catalog'
import { findPreset } from '@/core/presets'
import type { PresetIcon } from '@/core/presets/common/icon'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { useGeneratorStore } from '../store/store'
import type { RememberModelParams } from '../store/store-state'
import { presetTitleOf } from './preset-title'

interface ResolvedModelParams {
  entry: CatalogEntry | null
  selectedId: string
}

interface ResolvedModel {
  title: string | null
  badge: string | null
  icon: PresetIcon
}

interface ResolvedTitleParams {
  entry: CatalogEntry | null
  selectedId: string
  preset: VideoPreset | ImagePreset | null
}

function resolvedTitle(params: ResolvedTitleParams): string | null {
  const { entry, selectedId, preset } = params
  const entryTitle = entry?.preset?.title

  if (!isNil(entryTitle)) {
    return entryTitle
  }

  const remembered = presetTitleOf(selectedId)

  if (!isNil(remembered)) {
    return remembered
  }

  return preset?.title ?? null
}

export function resolvedModel(params: ResolvedModelParams): ResolvedModel {
  const { entry, selectedId } = params
  const preset = entry?.preset ?? findPreset(selectedId) ?? findImagePreset(selectedId)
  const title = resolvedTitle({ entry, selectedId, preset })
  const badge = entry?.source.badge ?? null
  const icon = preset?.icon ?? 'sparkles'

  return { title, badge, icon }
}

interface PickerDraft {
  presetId: string
  setPreset: (id: string) => void
  rememberModel: (params: RememberModelParams) => void
  savedTitle: string | null
  savedBadge: string | null
  savedIcon: PresetIcon
  aspectRatio: string
}

export function usePickerDraft(isImage: boolean): PickerDraft {
  const video = useGeneratorStore(
    useShallow((state) => {
      return {
        presetId: state.presetId,
        setPreset: state.setPreset,
        rememberModel: state.rememberModel,
        savedTitle: state.modelTitle,
        savedBadge: state.modelBadge,
        savedIcon: state.modelIcon,
        aspectRatio: state.aspectRatio,
      }
    }),
  )

  const image = useImageGeneratorStore(
    useShallow((state) => {
      return {
        presetId: state.presetId,
        setPreset: state.setPreset,
        rememberModel: state.rememberModel,
        savedTitle: state.modelTitle,
        savedBadge: state.modelBadge,
        savedIcon: state.modelIcon,
      }
    }),
  )

  const active = isImage ? image : video

  return { ...active, aspectRatio: video.aspectRatio }
}
