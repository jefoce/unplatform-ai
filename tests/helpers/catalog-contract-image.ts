import { isEmpty, isEqual, isNil } from 'lodash-es'

import { primaryBinding } from '@/core/presets/common/bindings'
import type { ImagePreset } from '@/core/presets/image/types'

import { IMAGE_PRICING_CHECKS } from './catalog-contract-pricing-image'
import { collectImageBodyKeys, optionValues } from './catalog-image-body'
import {
  type CatalogSnapshot,
  diffLists,
  formatDiff,
  type ImageCatalogModel,
  imageOutputParameters,
  imageSupportedParameters,
  type ParameterSpec,
} from './catalog-snapshot'

interface ImageContractCheck {
  name: string
  run: (preset: ImagePreset, snapshot: CatalogSnapshot) => string[]
}

interface OutputParameterParams {
  key: string
  outputSpec: ParameterSpec
  liveParams: Record<string, ParameterSpec>
}

function imageModelOf(preset: ImagePreset, snapshot: CatalogSnapshot): ImageCatalogModel | null {
  const modelId = primaryBinding(preset).modelId

  return snapshot.imageById.get(modelId) ?? null
}

function missingImageModelViolation(preset: ImagePreset): string[] {
  return [`model ${primaryBinding(preset).modelId} missing from images snapshot`]
}

function imageBindingViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const violations: string[] = []

  for (const binding of preset.bindings) {
    if (!snapshot.imageById.has(binding.modelId)) {
      violations.push(`model ${binding.modelId} missing from images snapshot`)
    }
  }

  return violations
}

function imageResolutionViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const presetResolutions = optionValues(preset.resolutions)
  const liveResolutions = model.supported_parameters?.resolution?.values ?? null

  if (isEqual(presetResolutions, liveResolutions)) {
    return []
  }

  return [
    `resolutions ${JSON.stringify(presetResolutions)} != snapshot ${JSON.stringify(liveResolutions)}`,
  ]
}

function imageAspectRatioViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const liveAspects = model.supported_parameters?.aspect_ratio?.values
  const diff = diffLists(preset.aspectRatios, liveAspects)

  return formatDiff('aspectRatios', diff)
}

function imageQualityViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const presetQualities = optionValues(preset.qualities)
  const liveQualities = model.supported_parameters?.quality?.values ?? null

  if (isEqual(presetQualities, liveQualities)) {
    return []
  }

  return [
    `qualities ${JSON.stringify(presetQualities)} != snapshot ${JSON.stringify(liveQualities)}`,
  ]
}

function imageBackgroundViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const presetBackgrounds = optionValues(preset.backgrounds)
  const liveBackgrounds = model.supported_parameters?.background?.values ?? null
  const violations: string[] = []

  if (!isEqual(presetBackgrounds, liveBackgrounds)) {
    violations.push(
      `backgrounds ${JSON.stringify(presetBackgrounds)} != snapshot ${JSON.stringify(liveBackgrounds)}`,
    )
  }

  if (
    !isNil(preset.defaultBackground) &&
    (isNil(presetBackgrounds) || !presetBackgrounds.includes(preset.defaultBackground))
  ) {
    violations.push(`defaultBackground ${preset.defaultBackground} not in backgrounds`)
  }

  return violations
}

function imageMaxNViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const liveMaxN = model.supported_parameters?.n?.max ?? null

  if (preset.maxN === liveMaxN) {
    return []
  }

  return [`maxN ${preset.maxN} != snapshot ${String(liveMaxN)}`]
}

function imageReferenceMaxViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const liveReferenceMax = model.supported_parameters?.input_references?.max ?? null

  if (preset.referenceMax === liveReferenceMax) {
    return []
  }

  return [`referenceMax ${preset.referenceMax} != snapshot ${String(liveReferenceMax)}`]
}

function imageSeedViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const liveParams = imageSupportedParameters(model)
  const liveOutputParams = imageOutputParameters(model)
  const hasLiveSeed = 'seed' in liveParams || 'seed' in liveOutputParams

  if (preset.seed === hasLiveSeed) {
    return []
  }

  return [`seed ${preset.seed} != snapshot ${String(hasLiveSeed)}`]
}

function imageResolutionDefaultViolations(preset: ImagePreset, model: ImageCatalogModel): string[] {
  const liveDefault = model.supported_parameters?.resolution?.default
  const presetResolutions = optionValues(preset.resolutions)

  if (!isNil(liveDefault)) {
    if (preset.defaultResolution === liveDefault) {
      return []
    }

    return [
      `defaultResolution ${String(preset.defaultResolution)} != snapshot ${String(liveDefault)}`,
    ]
  }

  if (isNil(presetResolutions)) {
    if (isNil(preset.defaultResolution)) {
      return []
    }

    return [`defaultResolution ${preset.defaultResolution} with null resolutions`]
  }

  if (!isNil(preset.defaultResolution) && presetResolutions.includes(preset.defaultResolution)) {
    return []
  }

  return [`defaultResolution ${String(preset.defaultResolution)} not in resolutions`]
}

function imageAspectDefaultViolations(preset: ImagePreset, model: ImageCatalogModel): string[] {
  const liveAspects = model.supported_parameters?.aspect_ratio?.values ?? []

  const isAspectAllowed =
    preset.aspectRatios.includes(preset.defaultAspectRatio) ||
    (preset.defaultAspectRatio === 'auto' &&
      (preset.aspectRatios.includes('auto') || liveAspects.includes('auto')))

  if (isAspectAllowed) {
    return []
  }

  return [`defaultAspectRatio ${preset.defaultAspectRatio} not allowed`]
}

function imageDefaultViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  return [
    ...imageResolutionDefaultViolations(preset, model),
    ...imageAspectDefaultViolations(preset, model),
  ]
}

function outputParameterViolations(params: OutputParameterParams): string[] {
  const { key, outputSpec, liveParams } = params
  const liveSpec = liveParams[key]

  if (isNil(liveSpec)) {
    return [`output parameter ${key} missing from supported_parameters`]
  }

  const violations: string[] = []

  if (!isNil(outputSpec.values) && !isEqual(outputSpec.values, liveSpec.values ?? [])) {
    violations.push(`output parameter ${key} values disagree`)
  }

  if (!isNil(outputSpec.min) && outputSpec.min !== liveSpec.min) {
    violations.push(`output parameter ${key} min disagrees`)
  }

  if (!isNil(outputSpec.max) && outputSpec.max !== liveSpec.max) {
    violations.push(`output parameter ${key} max disagrees`)
  }

  return violations
}

function imageOutputParameterViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const liveParams = imageSupportedParameters(model)
  const liveOutputParams = imageOutputParameters(model)
  const violations: string[] = []

  for (const [key, outputSpec] of Object.entries(liveOutputParams)) {
    violations.push(...outputParameterViolations({ key, outputSpec, liveParams }))
  }

  return violations
}

function imageParamsBodyViolations(preset: ImagePreset, snapshot: CatalogSnapshot): string[] {
  const model = imageModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingImageModelViolation(preset)
  }

  const liveParams = imageSupportedParameters(model)

  const missingParams = preset.params.filter((param) => {
    return !Object.hasOwn(liveParams, param)
  })

  const keys = collectImageBodyKeys(preset)
  const allowed = new Set<string>(['model', 'prompt', ...Object.keys(liveParams)])

  const offending = [...keys]
    .filter((key) => {
      return !allowed.has(key)
    })
    .sort()

  const violations: string[] = []

  if (!isEmpty(missingParams)) {
    violations.push(`params not in supported_parameters: ${missingParams.join(', ')}`)
  }

  if (!isEmpty(offending)) {
    violations.push(`unexpected request body keys: ${offending.join(', ')}`)
  }

  return violations
}

export const IMAGE_CONTRACT_CHECKS: readonly ImageContractCheck[] = [
  { name: 'binding', run: imageBindingViolations },
  { name: 'resolutions', run: imageResolutionViolations },
  { name: 'aspectRatios', run: imageAspectRatioViolations },
  { name: 'qualities', run: imageQualityViolations },
  { name: 'backgrounds', run: imageBackgroundViolations },
  { name: 'maxN', run: imageMaxNViolations },
  { name: 'referenceMax', run: imageReferenceMaxViolations },
  { name: 'seed', run: imageSeedViolations },
  { name: 'defaults', run: imageDefaultViolations },
  { name: 'outputParams', run: imageOutputParameterViolations },
  { name: 'params/requestBody', run: imageParamsBodyViolations },
  ...IMAGE_PRICING_CHECKS,
]
