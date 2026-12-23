import { isNil } from 'lodash-es'

import type { ImagePreset } from '@/core/presets/image/types'
import { type ImageOutputTokenPlan, isVideoBillingModel } from '@/core/pricing/types'

function outputRates(preset: ImagePreset): number[] {
  return Object.entries(preset.bindings[0].pricing.fallback)
    .filter(([key]) => {
      return key.startsWith('output_image_')
    })
    .map(([, value]) => {
      return value
    })
}

function planHasResolution(plan: ImageOutputTokenPlan): boolean {
  if (plan.kind === 'constant' || plan.kind === 'measured') {
    return false
  }

  if (plan.kind === 'anchors') {
    return Object.keys({ ...plan.exact, ...plan.scaled }).length > 1
  }

  return plan.rules.some((rule) => {
    return !isNil(rule.when.resolution)
  })
}

function planHasCondition(plan: ImageOutputTokenPlan, key: 'quality' | 'aspect'): boolean {
  if (plan.kind === 'measured') {
    return key === 'aspect' || Object.keys(plan.squareTokens).length > 0
  }

  if (plan.kind !== 'rules') {
    return false
  }

  return plan.rules.some((rule) => {
    return !isNil(rule.when[key])
  })
}

function legacyResolutionAffects(preset: ImagePreset): boolean {
  const { pricing } = preset.bindings[0]

  if (pricing.formula === 'imageTokens') {
    return (
      pricing.tokens?.output.some((rule) => {
        return !isNil(rule.when.resolution)
      }) ?? false
    )
  }

  return new Set(outputRates(preset)).size > 1
}

export function resolutionAffects(preset: ImagePreset): boolean {
  const billing = preset.bindings[0].pricing.billing

  if (isNil(billing) || isVideoBillingModel(billing)) {
    return legacyResolutionAffects(preset)
  }

  if (billing.kind === 'imagePerImage') {
    return new Set(outputRates(preset)).size > 1
  }

  return planHasResolution(billing.outputTokens)
}

function legacyConditionAffects(preset: ImagePreset, key: 'quality' | 'aspect'): boolean {
  const { pricing } = preset.bindings[0]

  if (pricing.formula !== 'imageTokens') {
    return false
  }

  return (
    pricing.tokens?.output.some((rule) => {
      return !isNil(rule.when[key])
    }) ?? false
  )
}

export function tokenConditionAffects(preset: ImagePreset, key: 'quality' | 'aspect'): boolean {
  const billing = preset.bindings[0].pricing.billing

  if (isNil(billing) || isVideoBillingModel(billing)) {
    return legacyConditionAffects(preset, key)
  }

  if (billing.kind === 'imagePerImage') {
    return key === 'quality' && billing.criteria.usesQuality
  }

  return planHasCondition(billing.outputTokens, key)
}

function legacyReferenceAffects(preset: ImagePreset): boolean {
  const { pricing } = preset.bindings[0]
  const unit = pricing.formula === 'imageTokens' ? 'token' : 'image'
  const rate = pricing.fallback[`input_image_base_${unit}`]

  if (isNil(rate) || rate <= 0) {
    return false
  }

  return pricing.formula === 'perImage' || (pricing.tokens?.reference ?? 0) > 0
}

export function referenceAffects(preset: ImagePreset): boolean {
  const billing = preset.bindings[0].pricing.billing

  if (isNil(billing) || isVideoBillingModel(billing)) {
    return legacyReferenceAffects(preset)
  }

  if (billing.kind === 'imagePerImage') {
    const rate = preset.bindings[0].pricing.fallback.input_image_base_image

    return !isNil(billing.referenceImages) && !isNil(rate) && rate > 0
  }

  return !isNil(billing.inputImage) && billing.inputImage.tokens > 0
}
