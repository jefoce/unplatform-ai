import 'server-only'

import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { referenceVideoSeconds } from '@/core/duration-limits'
import type { VideoPreset } from '@/core/presets/video/types'
import type { VideoPriceInput } from '@/core/pricing/video-context'
import { referenceSlots } from '@/core/prompt-tokens'
import type { GenerationInput } from '@/core/schemas/generation-record'
import { editClipOf, editTerms } from '@/core/video-edit/edit-input'

interface DraftPriceDataParams {
  preset: VideoPreset
  input: GenerationInput
  uploads: UploadsById
}

interface BilledSeconds {
  output: number
  reference: number
}

export interface DraftPriceData {
  price: VideoPriceInput
  referenceSeconds: number
}

/**
 * Seconds a run bills. An edit bills by its clip.
 */
function billedSecondsOf(params: DraftPriceDataParams): BilledSeconds {
  const { preset, input, uploads } = params
  const clipSec = editClipOf(input, uploads)?.durationSec

  if (!isNil(preset.edit) && !isNil(clipSec)) {
    const terms = editTerms(preset.edit, clipSec)

    return { output: terms.billedOutputSec, reference: terms.billedInputSec }
  }

  let references: readonly string[] = []

  if (input.tab === 'references') {
    references = input.references
  }

  return { output: input.duration, reference: referenceVideoSeconds({ references, uploads }) }
}

/**
 * What one draft costs, read from its settings and the files it sends.
 */
export function draftPriceData(params: DraftPriceDataParams): DraftPriceData {
  const { input, uploads } = params
  let references: readonly string[] = []

  if (input.tab !== 'frames') {
    references = input.references
  }

  const { counts } = referenceSlots(references, (id) => {
    return uploads[id]?.kind
  })

  const seconds = billedSecondsOf(params)
  let frameImages = 0

  if (input.tab === 'frames') {
    if (!isNil(input.frames.start)) {
      frameImages += 1
    }

    if (!isNil(input.frames.end)) {
      frameImages += 1
    }
  }

  return {
    referenceSeconds: seconds.reference,
    price: {
      resolution: input.resolution,
      aspect: input.aspectRatio,
      quality: input.quality,
      audio: input.audio,
      duration: seconds.output,
      promptChars: input.prompt.length,
      references: counts,
      frameImages,
      referenceSeconds: seconds.reference,
    },
  }
}
