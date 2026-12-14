import 'server-only'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { fullFrameFor, identityFrameFor, type MaskFrame } from '@/core/mask/frame'
import type { MaskTransport } from '@/core/mask/transport'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

import { getUpload } from '../repos/uploads'

interface MaskFrameOfParams {
  input: ImageGenerationInput
  transport: MaskTransport
}

/**
 * The source-to-request transform recorded on the run, so the composite maps
 * the model output back without guessing from its size. Only the guide
 * transport pads the source, every other transport sends it unpadded.
 */
export async function maskFrameOf(params: MaskFrameOfParams): Promise<MaskFrame | undefined> {
  const { input, transport } = params
  const primaryId = input.maskPrimaryImageId

  if (!isNonEmptyString(primaryId)) {
    return undefined
  }

  const upload = await getUpload(primaryId)

  if (isNil(upload)) {
    return undefined
  }

  const width = upload.width
  const height = upload.height

  if (isNil(width) || isNil(height) || width <= 0 || height <= 0) {
    return undefined
  }

  if (transport !== 'guide') {
    return identityFrameFor({ width, height })
  }

  return fullFrameFor({ source: { width, height }, aspect: input.aspectRatio })
}

/**
 * Pixels of the frame a mask run bills, undefined for a text run.
 */
export async function maskOutputPixels(params: MaskFrameOfParams): Promise<number | undefined> {
  const frame = await maskFrameOf(params)

  if (isNil(frame)) {
    return undefined
  }

  return frame.frameWidth * frame.frameHeight
}

interface RecordInputForParams {
  input: ImageGenerationInput
  keptSeed: number | null
  maskFrame?: MaskFrame
}

/**
 * The input saved on the record, with the frame added when the run masks.
 */
export function recordInputFor(params: RecordInputForParams): ImageGenerationInput {
  const { input, keptSeed, maskFrame } = params

  const recordInput: ImageGenerationInput = {
    ...input,
    references: [...input.references],
    seed: keptSeed,
  }

  if (!isNil(maskFrame)) {
    recordInput.maskFrame = maskFrame
  }

  return recordInput
}
