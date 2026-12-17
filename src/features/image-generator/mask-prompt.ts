'use client'

import { flatMap, isEmpty, isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { isNonEmptyString } from '@/core/guards'
import { rewriteRefAreaPrompts } from '@/core/mask/area-body'
import { maskAreaNumber, type MaskDoc, maskRefUsages } from '@/core/mask/areas'
import { maskTransportForPreset } from '@/core/mask/images'
import {
  areaBodiesOf,
  areaDefaultBody,
  buildMaskPrompt,
  MASK_AREA_BLEND_TEXT,
  MASK_AREA_PLACEHOLDER,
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

/**
 * Copy of the lines the builder wrote last, for restoring after Undo.
 */
export function maskPromptLines(): string[] {
  return [...currentAreaLines]
}

export function restoreMaskPromptLines(lines: readonly string[]): void {
  currentAreaLines = [...lines]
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

function stripLines(prompt: string, lines: readonly string[]): string {
  const kept = prompt.split('\n').filter((line) => {
    return !lines.includes(line)
  })

  return kept.join('\n').trim()
}

/**
 * Drops the lines the builder wrote last, keeping the user text.
 */
export function stripMaskPromptLines(prompt: string): string {
  return stripLines(prompt, currentAreaLines)
}

interface MaskPromptUserTextParams {
  preset: ImagePreset
  doc: MaskDoc
  uploads: UploadsById
  prompt: string
}

/**
 * User text with the area lines of a stored mask prompt removed.
 */
export function maskPromptUserText(params: MaskPromptUserTextParams): string {
  const { preset, doc, uploads, prompt } = params

  if (preset.promptMaxChars === 0) {
    return prompt.trim()
  }

  const lines = buildPrompt({
    preset,
    doc,
    uploads,
    userText: '',
    areaBodies: promptBodies(doc),
  }).areaLines

  return stripLines(prompt, lines)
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
    userText: stripMaskPromptLines(currentPrompt),
    areaBodies: bodiesOf(source.doc, currentPrompt),
  })

  currentAreaLines = result.areaLines

  return result.prompt
}

interface RewriteMaskDocRefsParams {
  preset: ImagePreset
  oldDoc: MaskDoc
  newDoc: MaskDoc
}

/**
 * Rewrites ref numbers and reference phrases after the ref list changes.
 */
export function rewriteMaskDocRefs(params: RewriteMaskDocRefsParams): MaskDoc {
  const { preset, oldDoc, newDoc } = params
  const transport = maskTransportForPreset(preset, promptAreas(oldDoc).length)

  const areas = rewriteRefAreaPrompts({
    oldAreas: oldDoc.areas,
    newAreas: newDoc.areas,
    transport,
    labelTemplate: preset.refLabel,
  })

  return { ...newDoc, areas }
}

interface SyncMaskDocPromptParams {
  preset: ImagePreset
  doc: MaskDoc
  uploads: UploadsById
  prompt: string
}

interface PromptBodyKindParams {
  body: string
  defaultBody: string
  refId: string | null
}

function promptBodyKind(params: PromptBodyKindParams): string {
  const { body, defaultBody, refId } = params
  const trimmed = body.trim()

  if (trimmed === '' || trimmed === MASK_AREA_PLACEHOLDER) {
    return ''
  }

  if (!isNil(refId) && trimmed === MASK_AREA_BLEND_TEXT) {
    return ''
  }

  if (trimmed === defaultBody.trim()) {
    return ''
  }

  return trimmed
}

/**
 * Copies the area line bodies from the prompt bar into the mask document.
 */
export function syncMaskDocPrompt(params: SyncMaskDocPromptParams): MaskDoc {
  const { preset, doc, uploads, prompt } = params
  const areas = promptAreas(doc)

  if (areas.length === 0) {
    return doc
  }

  const refs = promptRefs(doc, uploads)
  const transport = maskTransportForPreset(preset, areas.length)
  const bodies = areaBodiesOf(prompt)
  let hasChange = false

  const nextAreas = doc.areas.map((area) => {
    const promptArea = areas.find((entry) => {
      return entry.number === maskAreaNumber(doc, area.id)
    })

    if (isNil(promptArea)) {
      return area
    }

    const body = bodies.get(promptArea.number)

    if (isNil(body)) {
      return area
    }

    const defaultBody = areaDefaultBody({
      area: promptArea,
      transport,
      refs,
      labelTemplate: preset.refLabel,
    })

    const next = promptBodyKind({ body, defaultBody, refId: area.refId })
    const previous = area.prompt ?? ''

    if (next === '') {
      if (isEmpty(previous)) {
        return area
      }

      hasChange = true

      return { ...area, prompt: '' }
    }

    if (next === previous) {
      return area
    }

    hasChange = true

    return { ...area, prompt: next }
  })

  if (!hasChange) {
    return doc
  }

  return { ...doc, areas: nextAreas }
}
