import { isEmpty, isNil, uniq } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { primaryBinding } from '@/core/presets/common/bindings'
import type { VideoPreset, VideoQuality } from '@/core/presets/video/types'
import { parseVideoPricingSkus, type PriceLine, quoteVideoLines } from '@/core/pricing/lines'
import { quote as quoteFallback } from '@/core/pricing/quote'
import { type VideoQuoteContext, videoQuoteContext } from '@/core/pricing/video-context'

import { type CatalogSnapshot, type VideoCatalogModel } from './catalog-snapshot'
import {
  addViolation,
  combine,
  createViolationList,
  finishViolations,
  relativeDiff,
  shortNumber,
  type ViolationList,
} from './pricing-contract-common'

interface VideoRefCombo {
  referenceImages: number
  hasVideoInput: boolean
  referenceSeconds: number
}

interface FallbackDiffParams {
  preset: VideoPreset
  ctx: VideoQuoteContext
  liveTotal: number
}

function videoModelOf(preset: VideoPreset, snapshot: CatalogSnapshot): VideoCatalogModel | null {
  return snapshot.videoById.get(primaryBinding(preset).modelId) ?? null
}

function snapshotLines(model: VideoCatalogModel): PriceLine[] {
  return parseVideoPricingSkus(model.pricing_skus ?? {}).lines
}

function audioOptions(preset: VideoPreset): boolean[] {
  if (!preset.audio.supported) {
    return [false]
  }

  if (preset.audio.canDisable) {
    return [true, false]
  }

  return [true]
}

function videoRefCombos(preset: VideoPreset): VideoRefCombo[] {
  const combos = uniq([0, 1, preset.references.image]).map((referenceImages) => {
    return { referenceImages, hasVideoInput: false, referenceSeconds: 0 }
  })

  if (preset.references.video > 0) {
    combos.push({ referenceImages: 0, hasVideoInput: true, referenceSeconds: 1 })
    combos.push({ referenceImages: 1, hasVideoInput: true, referenceSeconds: 1 })
  }

  return combos
}

function videoContexts(preset: VideoPreset): VideoQuoteContext[] {
  const qualities: readonly (VideoQuality | null)[] = preset.qualities ?? [null]

  const durations = preset.duration.options ?? [
    preset.duration.min,
    preset.duration.default,
    preset.duration.max,
  ]

  const seeds = combine(preset.resolutions, preset.aspectRatios, (resolution, aspect) => {
    return { resolution, aspect }
  })

  const withQuality = combine(seeds, qualities, (seed, quality) => {
    return { ...seed, quality }
  })

  const withAudio = combine(withQuality, audioOptions(preset), (seed, isAudio) => {
    return { ...seed, audio: isAudio }
  })

  const withDuration = combine(withAudio, durations, (seed, duration) => {
    return { ...seed, duration }
  })

  const withRefs = combine(withDuration, videoRefCombos(preset), (seed, refs) => {
    return { ...seed, refs }
  })

  return withRefs.map((seed) => {
    return videoQuoteContext({
      preset,
      input: {
        resolution: seed.resolution,
        aspect: seed.aspect,
        quality: seed.quality,
        audio: seed.audio,
        duration: seed.duration,
        promptChars: 0,
        references: {
          image: seed.refs.referenceImages,
          video: seed.refs.hasVideoInput ? 1 : 0,
          audio: 0,
        },
        frameImages: 0,
        referenceSeconds: seed.refs.referenceSeconds,
      },
    })
  })
}

function describeContext(ctx: VideoQuoteContext): string {
  const quality = ctx.quality ?? 'auto'

  return `resolution=${ctx.resolution} aspect=${ctx.aspect} quality=${quality} audio=${String(ctx.audio)} duration=${String(ctx.duration)} refs=${String(ctx.referenceImages)} videoInput=${String(ctx.hasVideoInput)} referenceSeconds=${String(ctx.referenceSeconds)}`
}

function coverageViolation(
  preset: VideoPreset,
  ctx: VideoQuoteContext,
  lines: readonly PriceLine[],
): string | null {
  let reason: string | null = null

  try {
    const result = quoteVideoLines({
      preset,
      binding: primaryBinding(preset),
      ctx,
      lines,
      source: 'live',
    })

    if (isNil(result.quote) || !Number.isFinite(result.quote.total) || result.quote.total <= 0) {
      reason = result.reason ?? 'unresolved line'
    }
  } catch (error) {
    reason = messageOf(error)
  }

  if (isNil(reason)) {
    return null
  }

  return `${preset.id} ${describeContext(ctx)}: ${reason}`
}

function fallbackDiffLine(params: FallbackDiffParams): string | null {
  const { preset, ctx, liveTotal } = params
  const fallback = quoteFallback({ preset, binding: primaryBinding(preset), ctx })

  if (isNil(fallback) || fallback.total <= 0) {
    return null
  }

  const difference = relativeDiff(liveTotal, fallback.total)

  if (difference <= 0.1) {
    return null
  }

  const percent = Math.round(difference * 100)

  return `${preset.id} ${describeContext(ctx)}: fallback ${shortNumber(fallback.total)} vs live ${shortNumber(liveTotal)} (${String(percent)}%)`
}

function collectCoverage(
  preset: VideoPreset,
  lines: readonly PriceLine[],
  list: ViolationList,
): void {
  for (const ctx of videoContexts(preset)) {
    const violation = coverageViolation(preset, ctx, lines)

    if (!isNil(violation)) {
      addViolation(list, violation)
    }
  }
}

export function videoPricingLinesViolations(
  preset: VideoPreset,
  snapshot: CatalogSnapshot,
): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return [`missing snapshot model ${primaryBinding(preset).modelId}`]
  }

  const parsed = parseVideoPricingSkus(model.pricing_skus ?? {})
  const violations: string[] = []

  if (isEmpty(parsed.lines)) {
    violations.push('no pricing lines parsed')
  }

  if (!isEmpty(parsed.unknownKeys)) {
    violations.push(`unknown pricing keys: ${parsed.unknownKeys.join(', ')}`)
  }

  return violations
}

export function videoPricingCoverageViolations(
  preset: VideoPreset,
  snapshot: CatalogSnapshot,
): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return [`missing snapshot model ${primaryBinding(preset).modelId}`]
  }

  const list = createViolationList()

  collectCoverage(preset, snapshotLines(model), list)

  return finishViolations(list)
}

export function videoPricingFallbackViolations(
  preset: VideoPreset,
  snapshot: CatalogSnapshot,
): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return [`missing snapshot model ${primaryBinding(preset).modelId}`]
  }

  const lines = snapshotLines(model)
  const list = createViolationList()

  for (const ctx of videoContexts(preset)) {
    const live = quoteVideoLines({
      preset,
      binding: primaryBinding(preset),
      ctx,
      lines,
      source: 'live',
    })

    if (isNil(live.quote)) {
      addViolation(
        list,
        `${preset.id} ${describeContext(ctx)}: live unresolved: ${live.reason ?? 'no quote'}`,
      )
    } else {
      const violation = fallbackDiffLine({ preset, ctx, liveTotal: live.quote.total })

      if (!isNil(violation)) {
        addViolation(list, violation)
      }
    }
  }

  return finishViolations(list)
}

export const VIDEO_PRICING_CHECKS = [
  { name: 'pricing/lines', run: videoPricingLinesViolations },
  { name: 'pricing/coverage', run: videoPricingCoverageViolations },
  { name: 'pricing/fallback', run: videoPricingFallbackViolations },
] as const
