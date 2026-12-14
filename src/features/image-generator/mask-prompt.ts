'use client'

import { flatMap, isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { isNonEmptyString } from '@/core/guards'
import { maskAreaNumber, type MaskDoc, maskRefUsages } from '@/core/mask/areas'
import { maskTransportForPreset } from '@/core/mask/images'
import {
  areaBodiesOf,
  buildMaskPrompt,
  type MaskPromptArea,
  type MaskPromptRef,
  type MaskPromptResult,
} from '@/core/mask/prompt'
import type { ImagePreset } from '@/core/presets/image/types'

interface MaskPromptSource {
  preset: ImagePreset
  doc: MaskDoc
  uploads: UploadsById
}

interface MaskPromptTextParams extends MaskPromptSource {
  userText: string
  areaBodies?: ReadonlyMap<number, string>
}

interface RefreshMaskPromptParams extends MaskPromptSource {
  currentPrompt: string
}

let currentAreaLines: string[] = []

/**
 * Forgets the lines the last session wrote, so a restored prompt keeps its own.
 */
export function resetMaskPromptLines(): void {
  currentAreaLines = []
}

function promptAreas(doc: MaskDoc): MaskPromptArea[] {
  return flatMap(doc.areas, (area) => {
    if (isNil(area.rect)) {
      return []
    }

    return [
      {
        number: maskAreaNumber(doc, area.id),
        rect: area.rect,
        refId: area.refId,
      },
    ]
  })
}

function promptRefs(doc: MaskDoc, uploads: UploadsById): MaskPromptRef[] {
  return maskRefUsages(doc).map((usage) => {
    const area = doc.areas.find((entry) => {
      return entry.refId === usage.refId
    })

    return {
      id: usage.refId,
      label: uploads[usage.refId]?.originalName ?? usage.refId,
      versionId: area?.refVersionId ?? null,
    }
  })
}

function promptBodies(doc: MaskDoc): Map<number, string> {
  const bodies = new Map<number, string>()

  for (const area of doc.areas) {
    if (!isNil(area.rect) && isNonEmptyString(area.prompt)) {
      bodies.set(maskAreaNumber(doc, area.id), area.prompt)
    }
  }

  return bodies
}

function bodiesOf(doc: MaskDoc, text: string): Map<number, string> {
  const bodies = areaBodiesOf(text)

  for (const area of doc.areas) {
    if (isNil(area.rect) || isNil(area.prompt)) {
      continue
    }

    const number = maskAreaNumber(doc, area.id)

    if (isNonEmptyString(area.prompt)) {
      bodies.set(number, area.prompt)
      continue
    }

    // An area text cleared in the popover drops the old body. An area that was
    // never typed keeps the body the user edited in the prompt line.
    bodies.delete(number)
  }

  return bodies
}

function buildPrompt(params: MaskPromptTextParams): MaskPromptResult {
  const { preset, doc, uploads, userText, areaBodies } = params

  if (preset.promptMaxChars === 0) {
    return { prompt: '', areaLines: [] }
  }

  const areas = promptAreas(doc)

  return buildMaskPrompt({
    transport: maskTransportForPreset(preset, areas.length),
    areas,
    refs: promptRefs(doc, uploads),
    labelTemplate: preset.refLabel,
    userText,
    isPlaceholderShown: true,
    areaBodies: areaBodies ?? promptBodies(doc),
  })
}

/**
 * Drops the lines the builder wrote last, keeping the user text.
 */
function withoutAreaLines(prompt: string): string {
  const kept = prompt.split('\n').filter((line) => {
    return !currentAreaLines.includes(line)
  })

  return kept.join('\n').trim()
}

/**
 * First prompt of a mask session, built from the area document.
 */
export function startMaskPrompt(params: MaskPromptTextParams): string {
  const result = buildPrompt({ ...params, areaBodies: bodiesOf(params.doc, params.userText) })

  currentAreaLines = result.areaLines

  return result.prompt
}

/**
 * Rewrites only the area lines after an area change, keeping user text.
 */
export function refreshMaskPrompt(params: RefreshMaskPromptParams): string {
  const { currentPrompt, ...source } = params

  const result = buildPrompt({
    ...source,
    userText: withoutAreaLines(currentPrompt),
    areaBodies: bodiesOf(source.doc, currentPrompt),
  })

  currentAreaLines = result.areaLines

  return result.prompt
}
