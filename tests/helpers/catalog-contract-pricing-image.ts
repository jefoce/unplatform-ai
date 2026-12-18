import { isEmpty, isNil, uniq } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { planImageCalls } from '@/core/plan-image-calls'
import { primaryBinding } from '@/core/presets/common/bindings'
import type { ImageBackground, ImagePreset, ImageQuality } from '@/core/presets/image/types'
import { quoteImageLines } from '@/core/pricing/image-calculator'
import type { PriceLine } from '@/core/pricing/line-types'
import { parseImagePricingLines } from '@/core/pricing/lines'
import { type ImageQuoteContext, quote as quoteFallback } from '@/core/pricing/quote'

import { optionValues } from './catalog-image-body'
import {
  type CatalogSnapshot,
  type ImageEndpointsFile,
  loadImageEndpoints,
} from './catalog-snapshot'
import {
  addViolation,
  combine,
  createViolationList,
  finishViolations,
  relativeDiff,
  shortNumber,
  type ViolationList,
} from './pricing-contract-common'

interface ImageAuditContext {
  resolution: string | null
  aspectRatio: string
  quality: ImageQuality | null
  background: ImageBackground | null
  count: number
  references: number
}

interface FallbackDiffParams {
  preset: ImagePreset
  ctx: ImageAuditContext
  liveTotal: number
}

function imageEndpointsOf(
  preset: ImagePreset,
  snapshot: CatalogSnapshot,
): ImageEndpointsFile | null {
  return loadImageEndpoints(snapshot.dir, primaryBinding(preset).modelId)
}

function snapshotLines(file: ImageEndpointsFile): PriceLine[] {
  return file.endpoints.flatMap((endpoint) => {
    return parseImagePricingLines(endpoint.pricing).lines
  })
}

function imageContexts(preset: ImagePreset): ImageAuditContext[] {
  const presetResolutions = optionValues(preset.resolutions)
  const resolutions: readonly (string | null)[] = presetResolutions ?? [null]
  const presetQualities = optionValues(preset.qualities)

  const qualities: readonly (ImageQuality | null)[] = isNil(presetQualities)
    ? [null]
    : [null, ...presetQualities]

  const presetBackgrounds = optionValues(preset.backgrounds)

  const backgrounds: readonly (ImageBackground | null)[] = isNil(presetBackgrounds)
    ? [null]
    : [null, ...presetBackgrounds]

  const counts = uniq([1, preset.maxN])
  const referenceCounts = uniq([0, 1, preset.referenceMax])

  const seeds = combine(resolutions, preset.aspectRatios, (resolution, aspectRatio) => {
    return { resolution, aspectRatio }
  })

  const withQuality = combine(seeds, qualities, (seed, quality) => {
    return { ...seed, quality }
  })

  const withBackground = combine(withQuality, backgrounds, (seed, background) => {
    return { ...seed, background }
  })

  const withCount = combine(withBackground, counts, (seed, count) => {
    return { ...seed, count }
  })

  return combine(withCount, referenceCounts, (seed, references) => {
    return { ...seed, references }
  })
}

function quoteContextOf(preset: ImagePreset, ctx: ImageAuditContext): ImageQuoteContext {
  return {
    kind: 'image',
    count: ctx.count,
    calls: planImageCalls(ctx.count, preset).length,
    aspectRatio: ctx.aspectRatio,
    resolution: ctx.resolution,
    quality: ctx.quality,
    background: ctx.background,
    references: ctx.references,
    hasMask: false,
    promptChars: 0,
  }
}

function describeContext(ctx: ImageAuditContext): string {
  const resolution = ctx.resolution ?? 'default'
  const quality = ctx.quality ?? 'auto'
  const background = ctx.background ?? 'default'

  return `resolution=${resolution} aspect=${ctx.aspectRatio} quality=${quality} background=${background} count=${String(ctx.count)} references=${String(ctx.references)}`
}

function coverageViolation(
  preset: ImagePreset,
  ctx: ImageAuditContext,
  lines: readonly PriceLine[],
): string | null {
  let reason: string | null = null

  try {
    const result = quoteImageLines({
      preset,
      binding: primaryBinding(preset),
      ctx: quoteContextOf(preset, ctx),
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

  const fallback = quoteFallback({
    preset,
    binding: primaryBinding(preset),
    ctx: quoteContextOf(preset, ctx),
  })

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
  preset: ImagePreset,
  lines: readonly PriceLine[],
  list: ViolationList,
): void {
  for (const ctx of imageContexts(preset)) {
    const violation = coverageViolation(preset, ctx, lines)

    if (!isNil(violation)) {
      addViolation(list, violation)
    }
  }
}

function collectFallback(
  preset: ImagePreset,
  lines: readonly PriceLine[],
  list: ViolationList,
): void {
  for (const ctx of imageContexts(preset)) {
    const live = quoteImageLines({
      preset,
      binding: primaryBinding(preset),
      ctx: quoteContextOf(preset, ctx),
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
}

export function imagePricingLinesViolations(
  preset: ImagePreset,
  snapshot: CatalogSnapshot,
): string[] {
  const file = imageEndpointsOf(preset, snapshot)

  if (isNil(file)) {
    return [`missing snapshot endpoints ${primaryBinding(preset).modelId}`]
  }

  const parsed = file.endpoints.map((endpoint) => {
    return parseImagePricingLines(endpoint.pricing)
  })

  const lines = parsed.flatMap((result) => {
    return result.lines
  })

  const unknownKeys = uniq(
    parsed.flatMap((result) => {
      return result.unknownKeys
    }),
  )

  const violations: string[] = []

  if (isEmpty(lines)) {
    violations.push('no pricing lines parsed')
  }

  if (!isEmpty(unknownKeys)) {
    violations.push(`unknown pricing keys: ${unknownKeys.join(', ')}`)
  }

  return violations
}

export function imagePricingCoverageViolations(
  preset: ImagePreset,
  snapshot: CatalogSnapshot,
): string[] {
  const file = imageEndpointsOf(preset, snapshot)

  if (isNil(file)) {
    return [`missing snapshot endpoints ${primaryBinding(preset).modelId}`]
  }

  const list = createViolationList()

  collectCoverage(preset, snapshotLines(file), list)

  return finishViolations(list)
}

export function imagePricingFallbackViolations(
  preset: ImagePreset,
  snapshot: CatalogSnapshot,
): string[] {
  const file = imageEndpointsOf(preset, snapshot)

  if (isNil(file)) {
    return [`missing snapshot endpoints ${primaryBinding(preset).modelId}`]
  }

  const list = createViolationList()

  collectFallback(preset, snapshotLines(file), list)

  return finishViolations(list)
}

export const IMAGE_PRICING_CHECKS = [
  { name: 'pricing/lines', run: imagePricingLinesViolations },
  { name: 'pricing/coverage', run: imagePricingCoverageViolations },
  { name: 'pricing/fallback', run: imagePricingFallbackViolations },
] as const
