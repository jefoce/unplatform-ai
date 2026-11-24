import 'server-only'

import { isNil, uniq } from 'lodash-es'

import {
  buildMaskPrompt,
  type MaskPromptArea,
  type MaskPromptRef,
  type MaskPromptResult,
} from '@/core/mask/prompt'
import type { MaskRegion } from '@/core/mask/regions'
import { type MaskTransport, maskTransportFor } from '@/core/mask/transport'
import type { ImagePreset } from '@/core/presets/image/types'
import { renderRefLabel } from '@/core/prompt-tokens'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

import type { PreparedMask } from '../../providers/types'
import { resolveUploadSource } from '../source'
import { type MaskAreaSource, maskAreaSources, unionMaskPng } from './area-sources'
import { renderMaskGuide } from './guide'

export interface EncodedReference {
  id: string
  dataUrl: string
}

/**
 * The mask transport a record runs with, honoring the stored decision.
 */
function maskTransportOf(input: ImageGenerationInput, preset: ImagePreset): MaskTransport {
  const { maskMax, maskPrompts: hasMaskPrompts, maskTransport } = preset
  const areaCount = input.maskMode?.regions.length ?? 0

  return (
    input.maskMode?.transport ??
    maskTransportFor({
      maskMax,
      maskPrompts: hasMaskPrompts,
      apiTransport: maskTransport,
      // The upai 1 protocol has no per-area flag. Our mask wire carries the
      // prompt per mask, so a model that declares mask prompts speaks it.
      hasMasksV2Feature: hasMaskPrompts,
      areaCount,
    })
  )
}

export function maskReferenceIdsOf(input: ImageGenerationInput, preset: ImagePreset): string[] {
  const primaryId = input.maskPrimaryImageId

  if (isNil(primaryId)) {
    return input.references
  }

  const extras = input.maskRefIds ?? []

  if (maskTransportOf(input, preset) === 'guide') {
    // The guide takes one reference slot right after the source.
    const limit = Math.max(0, preset.referenceMax - 2)

    return uniq([primaryId, ...extras.slice(0, limit)])
  }

  return uniq([primaryId, ...extras])
}

function labelTemplateOf(preset: ImagePreset): string {
  return preset.refLabels?.image ?? preset.refLabel
}

function promptAreasOf(
  sources: readonly MaskAreaSource[],
  regions: readonly MaskRegion[],
): MaskPromptArea[] {
  return sources.map((source, offset) => {
    return {
      number: regions[offset]?.index ?? offset + 1,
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
    areas: promptAreasOf(sources, input.maskMode?.regions ?? []),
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
}

/**
 * Image 1 becomes the prefilled source, image 2 the guide, then the refs.
 */
async function applyGuideImages(params: ApplyGuideParams): Promise<void> {
  const { references, primaryId, sources } = params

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
      return { png: area.png, color: area.color, refFile: area.refFile }
    }),
  })

  const primary = references[index]

  if (isNil(primary)) {
    return
  }

  primary.dataUrl = dataUrlOf(rendered.prefilled)
  references.splice(index + 1, 0, { id: 'mask-guide', dataUrl: dataUrlOf(rendered.guide) })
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

  const transport = maskTransportOf(input, preset)

  const sources = await maskAreaSources({
    input,
    referenceIds,
    isRefFileNeeded: transport === 'guide',
  })

  const promptResult = maskPromptFor({ input, preset, transport, referenceIds, sources })

  if (transport === 'guide' && !isNil(primaryId) && sources.length > 0) {
    await applyGuideImages({ references, primaryId, sources })
  }

  const masks = await preparedMasksFor({
    transport,
    sources,
    areaLines: promptResult.areaLines,
  })

  return { prompt: promptResult.prompt, masks }
}
