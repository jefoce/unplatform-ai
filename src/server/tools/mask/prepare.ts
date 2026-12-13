import 'server-only'

import { isNil } from 'lodash-es'

import { fullFrameFor, type MaskFrame } from '@/core/mask/frame'
import { maskSentImages, maskTransportOf } from '@/core/mask/input-images'
import {
  buildMaskPrompt,
  type MaskPromptArea,
  type MaskPromptRef,
  type MaskPromptResult,
} from '@/core/mask/prompt'
import type { MaskTransport } from '@/core/mask/transport'
import type { ImagePreset } from '@/core/presets/image/types'
import { renderRefLabel } from '@/core/prompt-tokens'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

import sharp, { sharpQueue } from '../../media/sharp'
import type { PreparedMask } from '../../providers/types'
import { resolveUploadSource } from '../source'
import { type MaskAreaSource, maskAreaSources, unionMaskPng } from './area-sources'
import { renderMaskGuide } from './guide'

export interface EncodedReference {
  id: string
  dataUrl: string
}

function labelTemplateOf(preset: ImagePreset): string {
  return preset.refLabels?.image ?? preset.refLabel
}

export function promptAreasOf(sources: readonly MaskAreaSource[]): MaskPromptArea[] {
  return sources.map((source, offset) => {
    return {
      number: offset + 1,
      rect: source.rect,
      refId: source.refId,
    }
  })
}

interface MaskPromptForParams {
  input: ImageGenerationInput
  preset: ImagePreset
  transport: MaskTransport
  referenceIds: readonly string[]
  sources: readonly MaskAreaSource[]
}

function maskPromptFor(params: MaskPromptForParams): MaskPromptResult {
  const { input, preset, transport, referenceIds, sources } = params
  const labelTemplate = labelTemplateOf(preset)
  const primaryId = input.maskPrimaryImageId

  const sentRefIds = referenceIds.filter((id) => {
    return id !== primaryId
  })

  const slotBase = transport === 'guide' ? 3 : 2

  const refs: MaskPromptRef[] = sentRefIds.map((id, offset) => {
    return {
      id,
      label: renderRefLabel({ template: labelTemplate, kind: 'image', n: offset + slotBase }),
      versionId: null,
    }
  })

  return buildMaskPrompt({
    transport,
    areas: promptAreasOf(sources),
    refs,
    labelTemplate,
    userText: input.prompt,
  })
}

function dataUrlOf(png: Buffer): string {
  return `data:image/png;base64,${png.toString('base64')}`
}

interface ApplyGuideParams {
  references: EncodedReference[]
  primaryId: string
  sources: readonly MaskAreaSource[]
  frame: MaskFrame
}

interface PadToFrameParams {
  png: Buffer
  frame: MaskFrame
}

/**
 * Pads a guide image to the padded request frame, the same frame the composite
 * undoes. No content is cropped before it is sent.
 */
async function padToFrame(params: PadToFrameParams): Promise<Buffer> {
  const { png, frame } = params

  if (frame.padX === 0 && frame.padY === 0) {
    return png
  }

  return sharpQueue.run(() => {
    return sharp(png)
      .extend({
        top: frame.padY,
        left: frame.padX,
        bottom: frame.frameHeight - frame.sourceHeight - frame.padY,
        right: frame.frameWidth - frame.sourceWidth - frame.padX,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      })
      .png()
      .toBuffer()
  })
}

/**
 * Image 1 is the clean source, image 2 the guide, then the refs.
 */
async function applyGuideImages(params: ApplyGuideParams): Promise<void> {
  const { references, primaryId, sources, frame } = params

  const index = references.findIndex((reference) => {
    return reference.id === primaryId
  })

  if (index < 0) {
    return
  }

  const source = await resolveUploadSource(primaryId)

  const rendered = await renderMaskGuide({
    sourceFile: source.file,
    areas: sources.map((area) => {
      return { png: area.png, color: area.color }
    }),
  })

  const primary = references[index]

  if (isNil(primary)) {
    return
  }

  primary.dataUrl = dataUrlOf(await padToFrame({ png: rendered.source, frame }))

  references.splice(index + 1, 0, {
    id: 'mask-guide',
    dataUrl: dataUrlOf(await padToFrame({ png: rendered.guide, frame })),
  })
}

interface PreparedMasksParams {
  transport: MaskTransport
  sources: readonly MaskAreaSource[]
  areaLines: readonly string[]
}

async function preparedMasksFor(params: PreparedMasksParams): Promise<PreparedMask[]> {
  const { transport, sources, areaLines } = params

  if (transport === 'guide' || sources.length === 0) {
    return []
  }

  if (transport === 'native-areas') {
    return sources.map((source, offset) => {
      return {
        dataUrl: dataUrlOf(source.png),
        prompt: areaLines[offset] ?? null,
        refIndex: source.refIndex,
      }
    })
  }

  return [{ dataUrl: dataUrlOf(await unionMaskPng(sources)), prompt: null, refIndex: null }]
}

export interface PrepareMaskImagesParams {
  input: ImageGenerationInput
  preset: ImagePreset
  referenceIds: readonly string[]
  references: EncodedReference[]
}

export interface PreparedMaskImages {
  prompt: string | null
  masks: PreparedMask[]
}

/**
 * Prompt and mask PNGs for the transport, and the guide images in place.
 */
export async function prepareMaskImages(
  params: PrepareMaskImagesParams,
): Promise<PreparedMaskImages> {
  const { input, preset, referenceIds, references } = params
  const primaryId = input.maskPrimaryImageId

  // No mask primary means a plain reference submit. The prompt stays as typed.
  if (isNil(primaryId)) {
    return { prompt: input.prompt, masks: [] }
  }

  const transport = maskTransportOf({ preset, input })
  const plan = maskSentImages({ preset, input })

  const hasGuide = plan.some((image) => {
    return image.role === 'guide'
  })

  const sources = await maskAreaSources({
    input,
    referenceIds,
    isRefFileNeeded: hasGuide,
  })

  const promptResult = maskPromptFor({ input, preset, transport, referenceIds, sources })

  if (hasGuide && sources.length > 0) {
    const primarySource = await resolveUploadSource(primaryId)

    const frame = fullFrameFor({
      source: { width: primarySource.width, height: primarySource.height },
      aspect: input.aspectRatio,
    })

    await applyGuideImages({ references, primaryId, sources, frame })
  }

  const masks = await preparedMasksFor({
    transport,
    sources,
    areaLines: promptResult.areaLines,
  })

  return { prompt: promptResult.prompt, masks }
}
