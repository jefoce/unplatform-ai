import { isEmpty, isNil, uniq } from 'lodash-es'

import type {
  ImageBackground,
  ImageComplexity,
  ImageOption,
  ImagePreset,
  ImageQuality,
} from '@/core/presets/image/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { buildImageBody } from '@/server/providers/openrouter/images'
import type { ImageReferencePayload } from '@/server/providers/types'

interface ImageBaseCase {
  resolution: string | null
  aspectRatio: string
}

interface ImageLookCase {
  quality: ImageQuality | null
  background: ImageBackground | null
}

interface ImageRunCase {
  count: number
  seed: number | null
  complexity: ImageComplexity | null
}

interface ImageBodyCase extends ImageBaseCase, ImageLookCase, ImageRunCase {}

export function optionValues<T extends string>(
  options: readonly ImageOption<T>[] | null | undefined,
): T[] | null {
  if (isNil(options)) {
    return null
  }

  return options.map((option) => {
    return option.value
  })
}

export function collectImageBodyKeys(preset: ImagePreset): Set<string> {
  const cases = imageBodyCases(preset)

  const referenceCounts = uniq([0, 1, preset.referenceMax]).filter((count) => {
    return count <= preset.referenceMax
  })

  const keys = new Set<string>()

  for (const item of cases) {
    for (const count of referenceCounts) {
      const references = imageReferencePayloads(count)

      const input: ImageGenerationInput = {
        presetId: preset.id,
        prompt: 'a cat',
        count: item.count,
        aspectRatio: item.aspectRatio,
        resolution: item.resolution,
        quality: item.quality,
        background: item.background,
        complexity: item.complexity,
        references: references.map((reference) => {
          return reference.id
        }),
        seed: item.seed,
      }

      const body = buildImageBody({ preset, input, references })

      for (const key of Object.keys(body)) {
        keys.add(key)
      }
    }
  }

  return keys
}

function imageResolutionCases(preset: ImagePreset): ImageBaseCase[] {
  const resolutionValues = optionValues(preset.resolutions)
  let resolutions: readonly (string | null)[] = [null]

  if (!isNil(resolutionValues) && !isEmpty(resolutionValues)) {
    resolutions = resolutionValues
  }

  const cases: ImageBaseCase[] = []

  for (const resolution of resolutions) {
    for (const aspectRatio of preset.aspectRatios) {
      cases.push({ resolution, aspectRatio })
    }
  }

  return cases
}

function imageLookCases(preset: ImagePreset): ImageLookCase[] {
  const qualityValues = optionValues(preset.qualities)
  const backgroundValues = optionValues(preset.backgrounds)
  let qualities: readonly (ImageQuality | null)[] = [null]
  let backgrounds: readonly (ImageBackground | null)[] = [null]

  if (!isNil(qualityValues) && !isEmpty(qualityValues)) {
    qualities = qualityValues
  }

  if (!isNil(backgroundValues) && !isEmpty(backgroundValues)) {
    backgrounds = backgroundValues
  }

  const cases: ImageLookCase[] = []

  for (const quality of qualities) {
    for (const background of backgrounds) {
      cases.push({ quality, background })
    }
  }

  return cases
}

function imageComplexityCases(preset: ImagePreset): readonly (ImageComplexity | null)[] {
  const complexityValues = optionValues(preset.complexities)

  if (isNil(complexityValues) || isEmpty(complexityValues)) {
    return [null]
  }

  return complexityValues
}

function imageRunCases(preset: ImagePreset): ImageRunCase[] {
  const counts = uniq([1, preset.maxN])
  const seeds: readonly (number | null)[] = preset.seed ? [null, 42] : [null]
  const complexities = imageComplexityCases(preset)
  const cases: ImageRunCase[] = []

  for (const count of counts) {
    for (const seed of seeds) {
      for (const complexity of complexities) {
        cases.push({ count, seed, complexity })
      }
    }
  }

  return cases
}

function imageBodyCases(preset: ImagePreset): ImageBodyCase[] {
  const bases = imageResolutionCases(preset)
  const looks = imageLookCases(preset)
  const runs = imageRunCases(preset)
  const cases: ImageBodyCase[] = []

  for (const base of bases) {
    for (const look of looks) {
      for (const run of runs) {
        cases.push({ ...base, ...look, ...run })
      }
    }
  }

  return cases
}

function imageReferencePayloads(count: number): ImageReferencePayload[] {
  return Array.from({ length: count }, (_, index) => {
    return { id: `ref-${index}`, dataUrl: 'data:image/png;base64,AAAA' }
  })
}
