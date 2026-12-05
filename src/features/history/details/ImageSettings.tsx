'use client'

import { isNil } from 'lodash-es'
import { Brush, Layers2, Lock, Monitor, Sparkles } from 'lucide-react'

import { resolveReuseModel } from '@/core/presets/model-successors'
import { reuseModelNotice } from '@/core/presets/reuse-notice'
import { currentImagePreset } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { RatioIcon } from '@/ui/RatioIcon'

import { showReuseSwap } from '../actions/reuse-swap'
import { imageOutputSeed, imageSettingChips } from './details-info'

const SETTING_CLASSES =
  'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-control bg-surface py-1.25 pl-1.5 pr-2.5 text-xxs font-semibold text-fg'

interface ImageSettingsProps {
  item: ImageGridItem
}

/**
 * Setting chips the image preset supports, plus its output seed.
 */
export function ImageSettings(props: ImageSettingsProps) {
  const { item } = props
  const chips = imageSettingChips(item.source.input)
  const seed = imageOutputSeed(item)
  const maskAreaCount = item.source.input.maskMode?.regions.length ?? 0

  const handleUseSeed = () => {
    if (isNil(seed)) {
      return
    }

    const store = useImageGeneratorStore.getState()
    const input = item.source.input

    const resolved = resolveReuseModel({
      kind: 'image',
      modelId: input.presetId,
      options: {
        aspectRatio: input.aspectRatio,
        resolution: input.resolution,
        quality: input.quality,
        background: input.background,
        complexity: input.complexity ?? null,
      },
    })

    store.setPreset(resolved.presetId)

    const notice = reuseModelNotice(resolved, input.presetId)

    const handleUndo = () => {
      useImageGeneratorStore.getState().setPreset(input.presetId)
    }

    if (!isNil(notice)) {
      showReuseSwap({
        draftKey: 'image',
        message: notice,
        onUndo: handleUndo,
      })
    }

    const nextPreset = currentImagePreset(useImageGeneratorStore.getState().presetId)
    const nextSeed = nextPreset.seed ? seed : null

    store.setSeed(nextSeed)
    setWorkspaceTab('image')
  }

  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((chip) => {
        return (
          <span key={chip.kind} className={SETTING_CLASSES}>
            {chip.kind === 'resolution' && <Monitor size={14} className="text-fg-2" aria-hidden />}
            {chip.kind === 'quality' && <Sparkles size={14} className="text-fg-2" aria-hidden />}
            {chip.kind === 'background' && <Layers2 size={14} className="text-fg-2" aria-hidden />}
            {chip.kind === 'aspect' && (
              <RatioIcon ratio={item.source.input.aspectRatio} className="text-fg-2" />
            )}
            {chip.label}
          </span>
        )
      })}
      {maskAreaCount > 0 && (
        <span className={SETTING_CLASSES}>
          <Brush size={14} className="text-fg-2" aria-hidden />
          Mask {maskAreaCount}
        </span>
      )}
      {!isNil(seed) && (
        <span className={SETTING_CLASSES}>
          <Lock size={14} className="text-fg-2" aria-hidden />
          Seed {seed}
        </span>
      )}
      {!isNil(seed) && (
        <button
          type="button"
          onClick={handleUseSeed}
          className="inline-flex h-6 items-center rounded-control bg-surface px-2.5 text-xxs font-semibold text-fg transition hover:bg-hover focus-visible:bg-hover"
        >
          Use seed
        </button>
      )}
    </div>
  )
}
