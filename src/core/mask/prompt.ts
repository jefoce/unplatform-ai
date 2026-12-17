import { clamp, isEmpty, isNil } from 'lodash-es'

import { isNonEmptyString } from '../guards'
import { renderRefLabel } from '../prompt-tokens'
import type { MaskAreaRect } from './areas'
import { GUIDE_FOOTER, GUIDE_HEADER } from './guide-text'
import type { MaskTransport } from './transport'

export interface MaskPromptRef {
  id: string
  label: string
  versionId: string | null
}

export interface MaskPromptArea {
  number: number
  rect: MaskAreaRect
  refId: string | null
}

export interface AreaPromptLineParams {
  area: MaskPromptArea
  transport: MaskTransport
  refs: MaskPromptRef[]
  labelTemplate: string
  body?: string | null
}

export interface MaskPromptParams {
  transport: MaskTransport
  areas: MaskPromptArea[]
  refs: MaskPromptRef[]
  labelTemplate: string
  userText: string

  /**
   * Show the placeholder line while the user still writes the area.
   */
  isPlaceholderShown?: boolean

  // Bodies read before the generated lines were removed, so a refresh keeps an edit.
  areaBodies?: ReadonlyMap<number, string>
}

export interface MaskPromptResult {
  prompt: string
  areaLines: string[]
}

const UNION_HEADER = 'Image 1 is the photo to edit. Keep everything outside the areas unchanged.'

const PREVIOUS_GUIDE_HEADER =
  'Image 1 is the photo to edit. Image 2 marks the numbered areas. Keep everything outside the areas unchanged.'

const PREVIOUS_FOOTER = 'Do not draw the outlines or numbers.'

const LEGACY_HEADER =
  'Edit only the numbered areas marked in the guide image. Keep everything else unchanged.'

export const MASK_AREA_PLACEHOLDER = '<describe the change>'

export const MASK_AREA_BLEND_TEXT = 'blend in the reference naturally, match light and perspective'

const NO_REF_TEXT = MASK_AREA_PLACEHOLDER
const NO_REF_BLEND_TEXT = MASK_AREA_BLEND_TEXT
const AREA_LINE_PATTERN = /^Area \d+ \(.+\): .*$/
const LEGACY_AREA_LINE_PATTERN = /^Area \d+: .*$/
const GUIDE_REF_BASE = 3
const UNION_REF_BASE = 2

interface PositionParams {
  value: number
  low: string
  high: string
}

function thirdWord(params: PositionParams): string {
  const { value, low, high } = params

  if (value < 1 / 3) {
    return low
  }

  if (value > 2 / 3) {
    return high
  }

  return 'center'
}

/**
 * Thirds of the bounding-box center, the way a person describes a photo.
 */
export function areaPosition(rect: MaskAreaRect): string {
  const horizontal = thirdWord({ value: rect.x + rect.w / 2, low: 'left', high: 'right' })

  const vertical = thirdWord({ value: rect.y + rect.h / 2, low: 'upper', high: 'lower' })

  const words = [vertical, horizontal].filter((word) => {
    return word !== 'center' && word !== 'middle'
  })

  if (isEmpty(words)) {
    return 'center'
  }

  return words.join(' ')
}

function percent(value: number): number {
  return Math.round(clamp(value, 0, 1) * 100)
}

function areaRange(rect: MaskAreaRect): string {
  const x1 = percent(rect.x)
  const x2 = percent(rect.x + rect.w)
  const y1 = percent(rect.y)
  const y2 = percent(rect.y + rect.h)

  return `x ${x1}–${x2}%, y ${y1}–${y2}%`
}

interface AreaBodyParams {
  transport: MaskTransport
  ref: MaskPromptRef | undefined
  slot: number
  labelTemplate: string
}

function areaBody(params: AreaBodyParams): string {
  const { transport, ref, slot, labelTemplate } = params

  if (isNil(ref)) {
    return NO_REF_TEXT
  }

  if (transport === 'native-areas') {
    return NO_REF_BLEND_TEXT
  }

  let template = labelTemplate

  if (isEmpty(labelTemplate)) {
    template = ref.label
  }

  const label = renderRefLabel({ template, kind: 'image', n: slot })

  return `blend in ${label} naturally, match light and perspective.`
}

export interface AreaTextParams {
  prompt: string
  refId: string | null
}

export interface AreaText {
  value: string
  placeholder: string
  isCustom: boolean
}

/**
 * Value and placeholder the area text field opens with.
 * A non-custom area shows the reference default, or the empty placeholder.
 */
export function areaText(params: AreaTextParams): AreaText {
  const { prompt, refId } = params
  const trimmed = prompt.trim()
  const isCustom = isNonEmptyString(normalizeAreaPrompt(params))

  if (isNonEmptyString(trimmed)) {
    return { value: prompt, placeholder: '', isCustom }
  }

  if (!isNil(refId)) {
    return { value: MASK_AREA_BLEND_TEXT, placeholder: '', isCustom }
  }

  return { value: '', placeholder: MASK_AREA_PLACEHOLDER, isCustom }
}

/**
 * Stored body of one area. Empty, placeholder and untouched default mean default.
 */
export function normalizeAreaPrompt(params: AreaTextParams): string {
  const trimmed = params.prompt.trim()

  if (!isNonEmptyString(trimmed) || trimmed === MASK_AREA_PLACEHOLDER) {
    return ''
  }

  if (!isNil(params.refId) && trimmed === MASK_AREA_BLEND_TEXT) {
    return ''
  }

  return trimmed
}

export function areaDefaultBody(params: Omit<AreaPromptLineParams, 'body'>): string {
  const { area, transport, refs, labelTemplate } = params

  let ref: MaskPromptRef | undefined

  if (!isNil(area.refId)) {
    ref = refs.find((candidate) => {
      return candidate.id === area.refId
    })
  }

  let refIndex = 0

  if (!isNil(ref)) {
    refIndex = refs.indexOf(ref)
  }

  let base = UNION_REF_BASE

  if (transport === 'guide') {
    base = GUIDE_REF_BASE
  }

  return areaBody({ transport, ref, slot: base + refIndex, labelTemplate })
}

export function areaPromptLine(params: AreaPromptLineParams): string {
  const { area, transport, refs, labelTemplate } = params

  const fallback = areaDefaultBody({ area, transport, refs, labelTemplate })
  const typed = params.body?.trim()
  const isTyped = isNonEmptyString(typed) && typed !== NO_REF_TEXT
  const body = isTyped ? typed : fallback

  if (transport === 'native-areas') {
    return body
  }

  return `Area ${area.number} (${areaPosition(area.rect)}, ${areaRange(area.rect)}): ${body}`
}

function isPlaceholderLine(line: string): boolean {
  return line === NO_REF_TEXT || line.endsWith(`: ${NO_REF_TEXT}`)
}

export function areaBodiesOf(userText: string): Map<number, string> {
  const bodies = new Map<number, string>()
  const pattern = /^Area (\d+) \(.+\): (.*)$/

  for (const line of userText.split('\n')) {
    const match = pattern.exec(line.trim())

    if (isNil(match)) {
      continue
    }

    const number = Number(match[1])
    const body = match[2] ?? ''

    bodies.set(number, body)
  }

  return bodies
}

interface RewritePromptParams {
  userText: string
  header: string
  areaLines: string[]
  footer: string
}

function isGeneratedLine(line: string): boolean {
  const trimmed = line.trim()
  // The editor stores "Image 1" headers as "@Image 1" mention chips.
  const plain = trimmed.replaceAll('@', '')

  return (
    plain === GUIDE_HEADER ||
    plain === PREVIOUS_GUIDE_HEADER ||
    plain === UNION_HEADER ||
    plain === LEGACY_HEADER ||
    trimmed === GUIDE_FOOTER ||
    trimmed === PREVIOUS_FOOTER ||
    AREA_LINE_PATTERN.test(trimmed) ||
    LEGACY_AREA_LINE_PATTERN.test(trimmed)
  )
}

/**
 * Replaces the generated lines and keeps everything the user wrote around them.
 */
function rewritePrompt(params: RewritePromptParams): string {
  const { userText, header, areaLines, footer } = params

  const text = userText
    .split('\n')
    .filter((line) => {
      return !isGeneratedLine(line)
    })
    .join('\n')
    .trim()

  return [header, areaLines.join('\n'), text, footer].filter(isNonEmptyString).join('\n')
}

export function buildMaskPrompt(params: MaskPromptParams): MaskPromptResult {
  const { transport, areas, refs, labelTemplate, userText, isPlaceholderShown, areaBodies } = params

  const ordered = [...areas].sort((left, right) => {
    return left.number - right.number
  })

  const bodies = areaBodies ?? areaBodiesOf(userText)

  const lines = ordered.map((area) => {
    return areaPromptLine({
      area,
      transport,
      refs,
      labelTemplate,
      body: bodies.get(area.number) ?? null,
    })
  })

  // A request never carries the placeholder. The display keeps it to edit.
  const areaLines = lines.filter((line) => {
    return isPlaceholderShown === true || !isPlaceholderLine(line)
  })

  if (transport === 'native-areas') {
    // Each area line ships inside its own mask, so the job prompt is the rest.
    const text = rewritePrompt({ userText, header: '', areaLines: [], footer: '' })

    let prompt = areaLines.join('\n')

    if (isNonEmptyString(text)) {
      prompt = text
    }

    return { prompt, areaLines }
  }

  let header = UNION_HEADER

  if (transport === 'guide') {
    header = GUIDE_HEADER
  }

  return {
    prompt: rewritePrompt({ userText, header, areaLines, footer: GUIDE_FOOTER }),
    areaLines,
  }
}
