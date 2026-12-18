'use client'

import { isNil } from 'lodash-es'
import { Monitor } from 'lucide-react'

import type { CatalogEntry } from '@/core/catalog'
import { getPreset } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import {
  resolutionDisplay,
  resolutionHeight,
  videoResolutionChoices,
} from '@/core/presets/common/display'
import type { VideoPreset, VideoQuality } from '@/core/presets/video/types'
import type { PriceLine } from '@/core/pricing/line-types'
import type { PricingInfo } from '@/core/pricing/types'
import { videoQuoteContext } from '@/core/pricing/video-context'
import { pricePerSecWithFallback } from '@/core/pricing/video-rate'
import { isPriceVisibleFor } from '@/core/pricing/visibility'
import type { Dict } from '@/core/utility-types'
import { useModelEntry } from '@/lib/api/catalog'
import { Popover, PopoverContent } from '@/ui/Popover'

import { useGeneratorStore } from '../store/store'
import { hasVideoReference } from '../store/store-helpers'
import { ResolutionOption } from './ResolutionOption'
import { SettingsTrigger } from './SettingsTrigger'

interface ChoiceRateParams {
  preset: VideoPreset
  resolution: string
  aspect: string
  quality: VideoQuality | null
  isAudio: boolean
  hasVideoInput: boolean
  skus: Dict<number> | undefined
  listSkus: Dict<number> | undefined
  lines: readonly PriceLine[] | undefined
  listLines: readonly PriceLine[] | undefined
  discount: number
}

interface ChoiceRate {
  rate: number | null
  listRate: number | null
}

function choiceRate(params: ChoiceRateParams): ChoiceRate {
  const {
    preset,
    resolution,
    aspect,
    quality,
    isAudio,
    hasVideoInput,
    skus,
    listSkus,
    lines,
    listLines,
    discount,
  } = params

  const videoReferences = hasVideoInput ? 1 : 0

  const ctx = videoQuoteContext({
    preset,
    input: {
      resolution,
      aspect,
      quality,
      audio: isAudio,
      duration: preset.duration.default,
      promptChars: 0,
      references: { image: 0, video: videoReferences, audio: 0 },
      frameImages: 0,
      referenceSeconds: 0,
    },
  })

  const rate = pricePerSecWithFallback({ preset, ctx, skus, lines })
  let listRate: number | null = null

  if (discount > 0) {
    listRate = pricePerSecWithFallback({ preset, ctx, skus: listSkus, lines: listLines })
  }

  return { rate, listRate }
}

/** Local models hide a zero per-run price, API models always show. */
function showsResolutionRates(preset: VideoPreset, entry: CatalogEntry | null): boolean {
  const usd =
    entry?.pricing?.skus.per_run ?? primaryBinding(preset).pricing.fallback.per_run ?? null

  return isPriceVisibleFor(entry, usd)
}

/** The fallback note only makes sense next to a visible rate column. */
function showsFallbackFooter(
  isRateShown: boolean,
  pricing: PricingInfo | null | undefined,
): boolean {
  return isRateShown && pricing?.source === 'fallback'
}

/**
 * Resolution button and preset list with list and discounted per-second rates.
 */
export function ResolutionPopover() {
  const resolution = useGeneratorStore((state) => {
    return state.resolution
  })

  const setResolution = useGeneratorStore((state) => {
    return state.setResolution
  })

  const isAudio = useGeneratorStore((state) => {
    return state.audio
  })

  const aspect = useGeneratorStore((state) => {
    return state.aspectRatio
  })

  const quality = useGeneratorStore((state) => {
    return state.quality
  })

  const hasVideoInput = useGeneratorStore(hasVideoReference)

  const preset = getPreset(
    useGeneratorStore((state) => {
      return state.presetId
    }),
  )

  const entry = useModelEntry(preset.id)
  const pricing = entry?.pricing
  const selected = resolutionDisplay(preset, { resolution, aspect })
  const compact = resolutionHeight(preset, { resolution, aspect })
  const choices = videoResolutionChoices(preset, aspect)
  const isRateShown = showsResolutionRates(preset, entry)

  return (
    <Popover>
      <SettingsTrigger ariaLabel={`Resolution ${selected.label}`}>
        <Monitor size={16} />
        {isNil(compact) && selected.label}
        {isNil(compact) && !isNil(selected.detail) && (
          <span className="text-xs text-fg-2">{selected.detail}</span>
        )}
        {!isNil(compact) && compact}
      </SettingsTrigger>
      <PopoverContent
        align="end"
        className="max-h-[min(60vh,22rem)] w-56 space-y-1 overflow-y-auto"
      >
        {choices.map((choice) => {
          const { rate, listRate } = choiceRate({
            preset,
            resolution: choice.value,
            aspect,
            quality,
            isAudio,
            hasVideoInput,
            skus: pricing?.skus,
            listSkus: pricing?.listSkus,
            lines: pricing?.lines,
            listLines: pricing?.listLines,
            discount: pricing?.discount ?? 0,
          })

          return (
            <ResolutionOption
              key={choice.value}
              option={choice.value}
              label={choice.label}
              detail={choice.detail}
              isSelected={choice.value === resolution}
              rate={rate}
              listRate={listRate}
              discount={pricing?.discount ?? 0}
              isRateShown={isRateShown}
              onSelect={setResolution}
            />
          )
        })}
        {showsFallbackFooter(isRateShown, pricing) && (
          <p className="sticky bottom-0 bg-glass px-2 py-1 text-xxs text-fg-2">
            Saved rates, live price unavailable
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}
