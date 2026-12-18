import { isEmpty, isEqual, isNil, uniq } from 'lodash-es'

import { primaryBinding } from '@/core/presets/common/bindings'
import type { VideoPreset } from '@/core/presets/video/types'

import { VIDEO_PRICING_CHECKS } from './catalog-contract-pricing-video'
import {
  type CatalogSnapshot,
  diffLists,
  formatDiff,
  type VideoCatalogModel,
  videoOutputParameters,
} from './catalog-snapshot'
import { readVideoExtras, videoRequestBodyViolations } from './catalog-video-body'

interface VideoContractCheck {
  name: string
  run: (preset: VideoPreset, snapshot: CatalogSnapshot) => string[]
}

interface DurationRangeParams {
  preset: VideoPreset
  liveMin: number
  liveMax: number
}

function videoModelOf(preset: VideoPreset, snapshot: CatalogSnapshot): VideoCatalogModel | null {
  const modelId = primaryBinding(preset).modelId

  return snapshot.videoById.get(modelId) ?? null
}

function missingVideoModelViolation(preset: VideoPreset): string[] {
  return [`model ${primaryBinding(preset).modelId} missing from videos snapshot`]
}

function videoBindingViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const violations: string[] = []

  for (const binding of preset.bindings) {
    if (binding.provider !== 'openrouter') {
      violations.push(`binding ${binding.modelId} provider ${binding.provider} is not openrouter`)
    }

    if (!snapshot.videoById.has(binding.modelId)) {
      violations.push(`model ${binding.modelId} missing from videos snapshot`)
    }
  }

  return violations
}

function videoResolutionViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  const diff = diffLists(preset.resolutions, model.supported_resolutions)

  return formatDiff('resolutions', diff)
}

function videoAspectRatioViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  const diff = diffLists(preset.aspectRatios, model.supported_aspect_ratios)

  return formatDiff('aspectRatios', diff)
}

function positiveDurations(model: VideoCatalogModel): number[] {
  return uniq(
    (model.supported_durations ?? []).filter((value) => {
      return value > 0
    }),
  )
}

function durationRangeViolations(params: DurationRangeParams): string[] {
  const { preset, liveMin, liveMax } = params
  const violations: string[] = []

  if (preset.duration.min !== liveMin) {
    violations.push(`duration.min ${preset.duration.min} != snapshot min ${liveMin}`)
  }

  if (preset.duration.max !== liveMax) {
    violations.push(`duration.max ${preset.duration.max} != snapshot max ${liveMax}`)
  }

  if (
    preset.duration.default < preset.duration.min ||
    preset.duration.default > preset.duration.max
  ) {
    violations.push(
      `duration.default ${preset.duration.default} outside preset range ${preset.duration.min}-${preset.duration.max}`,
    )
  }

  if (preset.duration.default < liveMin || preset.duration.default > liveMax) {
    violations.push(
      `duration.default ${preset.duration.default} outside snapshot range ${liveMin}-${liveMax}`,
    )
  }

  return violations
}

function durationOptionViolations(preset: VideoPreset, liveDurations: readonly number[]): string[] {
  const options = preset.duration.options

  if (isNil(options)) {
    return []
  }

  const liveMin = Math.min(...liveDurations)
  const liveMax = Math.max(...liveDurations)

  const missingOptions = options.filter((option) => {
    return !liveDurations.includes(option)
  })

  const violations: string[] = []

  if (!isEmpty(missingOptions)) {
    violations.push(`duration options not in snapshot: ${missingOptions.join(', ')}`)
  }

  if (!options.includes(liveMin)) {
    violations.push(`duration options missing snapshot min ${liveMin}`)
  }

  if (!options.includes(liveMax)) {
    violations.push(`duration options missing snapshot max ${liveMax}`)
  }

  return violations
}

function videoDurationViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  const liveDurations = positiveDurations(model)

  if (isEmpty(liveDurations)) {
    return ['snapshot supported_durations is empty']
  }

  const liveMin = Math.min(...liveDurations)
  const liveMax = Math.max(...liveDurations)

  return [
    ...durationRangeViolations({ preset, liveMin, liveMax }),
    ...durationOptionViolations(preset, liveDurations),
  ]
}

function videoFrameViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  const liveFrames = model.supported_frame_images ?? []
  const hasFirstFrame = liveFrames.includes('first_frame')
  const hasLastFrame = liveFrames.includes('last_frame')
  const violations: string[] = []

  if (preset.frames.start !== hasFirstFrame) {
    violations.push(`frames.start ${preset.frames.start} != snapshot ${hasFirstFrame}`)
  }

  if (preset.frames.end !== hasLastFrame) {
    violations.push(`frames.end ${preset.frames.end} != snapshot ${hasLastFrame}`)
  }

  return violations
}

function videoAudioViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  const extras = readVideoExtras(preset)
  const hasLiveAudio = model.generate_audio === true
  const canLiveDisable = 'generate_audio' in videoOutputParameters(model)
  const canPresetDisable = extras.audio.canDisable
  const violations: string[] = []

  if (preset.audio.supported !== hasLiveAudio) {
    violations.push(`audio.supported ${preset.audio.supported} != snapshot ${String(hasLiveAudio)}`)
  }

  if (canPresetDisable !== canLiveDisable) {
    violations.push(
      `audio.canDisable ${String(canPresetDisable)} != snapshot ${String(canLiveDisable)}`,
    )
  }

  return violations
}

function videoSeedViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  const hasLiveSeed = 'seed' in videoOutputParameters(model)

  if (preset.seed === hasLiveSeed) {
    return []
  }

  return [`seed ${preset.seed} != snapshot ${String(hasLiveSeed)}`]
}

function videoQualityViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  const extras = readVideoExtras(preset)
  const presetQualities = extras.qualities ?? null
  const liveQualities = model.supported_qualities ?? null
  const defaultQuality = extras.defaultQuality
  const violations: string[] = []

  if (!isEqual(presetQualities, liveQualities)) {
    violations.push(
      `qualities ${JSON.stringify(presetQualities)} != snapshot ${JSON.stringify(liveQualities)}`,
    )
  }

  if (
    !isNil(defaultQuality) &&
    (isNil(presetQualities) || !presetQualities.includes(defaultQuality))
  ) {
    violations.push(`defaultQuality ${defaultQuality} not in qualities`)
  }

  return violations
}

function aspectDefaultViolations(preset: VideoPreset, liveAspects: readonly string[]): string[] {
  if (preset.defaultAspectRatio === 'auto') {
    const isAutoAllowed =
      preset.autoAspectWithFrames &&
      (preset.aspectRatios.includes('auto') || liveAspects.includes('auto'))

    if (!isAutoAllowed) {
      return ['defaultAspectRatio auto not allowed']
    }

    return []
  }

  if (preset.aspectRatios.includes(preset.defaultAspectRatio)) {
    return []
  }

  return [`defaultAspectRatio ${preset.defaultAspectRatio} not in aspectRatios`]
}

function videoDefaultViolations(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  const violations: string[] = []
  const liveAspects = model.supported_aspect_ratios ?? []

  if (!preset.resolutions.includes(preset.defaultResolution)) {
    violations.push(`defaultResolution ${preset.defaultResolution} not in resolutions`)
  }

  violations.push(...aspectDefaultViolations(preset, liveAspects))

  return violations
}

function videoRequestBodyRow(preset: VideoPreset, snapshot: CatalogSnapshot): string[] {
  const model = videoModelOf(preset, snapshot)

  if (isNil(model)) {
    return missingVideoModelViolation(preset)
  }

  return videoRequestBodyViolations({ preset, model, extras: readVideoExtras(preset) })
}

export const VIDEO_CONTRACT_CHECKS: readonly VideoContractCheck[] = [
  { name: 'binding', run: videoBindingViolations },
  { name: 'resolutions', run: videoResolutionViolations },
  { name: 'aspectRatios', run: videoAspectRatioViolations },
  { name: 'durations', run: videoDurationViolations },
  { name: 'frames', run: videoFrameViolations },
  { name: 'audio', run: videoAudioViolations },
  { name: 'seed', run: videoSeedViolations },
  { name: 'quality', run: videoQualityViolations },
  { name: 'defaults', run: videoDefaultViolations },
  { name: 'requestBody', run: videoRequestBodyRow },
  ...VIDEO_PRICING_CHECKS,
]
