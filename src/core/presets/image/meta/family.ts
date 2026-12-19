import { isNil } from 'lodash-es'

import { parseAspect } from '../../../media/geometry'
import {
  IMAGE_PROMPT_MAX_CHARS,
  IMAGE_REFERENCE_LIMITS,
  imageResolutionOptions,
} from '../../common/options'
import type { OutputSizes, SizeByAspect } from '../../common/output-sizes'
import type { ImageAspectChoice, ImageFamily, ImagePreset } from '../types'
import { META_ERRORS } from './errors'

const META_FAMILY_ID: ImageFamily = 'meta'

/**
 * Muse Image 2 ratios from the 2026-12-19 snapshot, in live order.
 */
export const META_IMAGE_RATIOS: readonly ImageAspectChoice[] = [
  '1:1',
  '1:2',
  '1:3',
  '1:4',
  '2:1',
  '2:3',
  '3:1',
  '2.35:1',
  '3:2',
  '3:4',
  '4:1',
  '4:3',
  '4:5',
  '5:2',
  '5:4',
  '5:7',
  '7:5',
  '9:16',
  '16:9',
  '9:19.5',
  '19.5:9',
  '9:20',
  '20:9',
  '9:21',
  '21:9',
]

/**
 * Muse Image 2 resolutions from the 2026-12-19 snapshot, in live order.
 */
const META_IMAGE_RESOLUTIONS = ['512', '768', '1K', '1.5K', '2K', '2.5K', '3.5K', '4K'] as const

const META_IMAGE_SIDES: Record<(typeof META_IMAGE_RESOLUTIONS)[number], number> = {
  '512': 512,
  '768': 768,
  '1K': 1024,
  '1.5K': 1536,
  '2K': 2048,
  '2.5K': 2560,
  '3.5K': 3584,
  '4K': 4096,
}

function even(value: number): number {
  return Math.round(value / 2) * 2
}

function sizeText(width: number, height: number): `${number}x${number}` {
  return `${width}x${height}`
}

function orientedSize(shortSide: number, sides: [number, number]): `${number}x${number}` {
  const [width, height] = sides

  if (width >= height) {
    return sizeText(even((shortSide * width) / height), shortSide)
  }

  return sizeText(shortSide, even((shortSide * height) / width))
}

function sizesForSide(shortSide: number): SizeByAspect {
  const entries = META_IMAGE_RATIOS.map((aspect) => {
    const sides = parseAspect(aspect)

    if (isNil(sides)) {
      throw new Error(`Invalid Muse Image aspect ratio ${aspect}`)
    }

    const size = orientedSize(shortSide, sides)

    return [aspect, size] as const
  })

  return Object.fromEntries(entries)
}

const META_IMAGE_OUTPUT_SIZES: OutputSizes = Object.fromEntries(
  META_IMAGE_RESOLUTIONS.map((resolution) => {
    return [resolution, sizesForSide(META_IMAGE_SIDES[resolution])]
  }),
)

/**
 * Shared Meta image settings. A model file adds identity and pricing.
 */
export const META_FAMILY = {
  family: META_FAMILY_ID,
  icon: 'sparkles',
  aspectRatios: META_IMAGE_RATIOS,
  defaultAspectRatio: '1:1',
  resolutions: imageResolutionOptions(META_IMAGE_RESOLUTIONS),
  // The snapshot publishes no default resolution.
  defaultResolution: '1K',
  outputSizes: META_IMAGE_OUTPUT_SIZES,
  qualities: null,
  defaultQuality: null,
  backgrounds: null,
  defaultBackground: null,
  seed: false,
  params: ['n', 'aspect_ratio', 'resolution', 'input_references'],
  maxN: 10,
  referenceMax: 10,
  referenceLimits: IMAGE_REFERENCE_LIMITS,
  promptMaxChars: IMAGE_PROMPT_MAX_CHARS,
  // "image 1" style, matching every built-in image preset.
  refLabel: 'image {n}',
  // No native mask field. A marked guide image carries the areas.
  maskTransport: 'guide',
  errors: META_ERRORS,
} as const satisfies Partial<ImagePreset>
