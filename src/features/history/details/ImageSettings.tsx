'use client'

import { isNil } from 'lodash-es'
import { Brush, Layers2, Lock, Monitor, Sparkles } from 'lucide-react'

import { maskRefIdsOf } from '@/features/image-generator/mask-doc'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { SETTING_BADGE_CLASSES } from '@/ui/Chip'
import { RatioIcon } from '@/ui/RatioIcon'

import { imageOutputSeed, imageSettingChips } from './details-info'

interface ImageSettingsProps {
  item: ImageGridItem
}

interface PluralLabels {
  one: string
  many: string
}

function countLabel(count: number, labels: PluralLabels): string {
  if (count === 1) {
    return `1 ${labels.one}`
  }

  return `${count} ${labels.many}`
}

function maskBadgeText(areaCount: number, refCount: number): string {
  const areas = countLabel(areaCount, { one: 'area', many: 'areas' })

  if (refCount === 0) {
    return `Mask ${areas}`
  }

  const refs = countLabel(refCount, { one: 'ref', many: 'refs' })

  return `Mask ${areas}, ${refs}`
}

/**
 * Setting chips the image preset supports, plus its output seed.
 */
export function ImageSettings(props: ImageSettingsProps) {
  const { item } = props
  const chips = imageSettingChips(item.source.input)
  const seed = imageOutputSeed(item)
  const maskAreaCount = item.source.input.maskMode?.regions.length ?? 0
  const maskRefCount = maskRefIdsOf(item.source.input.maskDoc ?? null).length

  return (
    <div data-image-settings className="flex flex-wrap gap-2">
      {chips.map((chip) => {
        return (
          <span key={chip.kind} className={SETTING_BADGE_CLASSES}>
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
        <span className={SETTING_BADGE_CLASSES}>
          <Brush size={14} className="text-fg-2" aria-hidden />
          {maskBadgeText(maskAreaCount, maskRefCount)}
        </span>
      )}
      {!isNil(seed) && (
        <span className={SETTING_BADGE_CLASSES}>
          <Lock size={14} className="text-fg-2" aria-hidden />
          Seed {seed}
        </span>
      )}
    </div>
  )
}
