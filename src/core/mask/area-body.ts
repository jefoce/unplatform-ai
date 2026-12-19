import { escapeRegExp, isEmpty, isNil } from 'lodash-es'

import { renderRefLabel } from '../prompt-tokens'
import { MASK_AREA_BLEND_TEXT, MASK_AREA_PLACEHOLDER } from './prompt'
import type { MaskTransport } from './transport'

export interface RefAreaFields {
  id: string
  refId: string | null
  prompt?: string
}

export interface RewriteRefAreaPromptsParams<T extends RefAreaFields> {
  oldAreas: readonly RefAreaFields[]
  newAreas: readonly T[]
  transport: MaskTransport
  labelTemplate: string
}

interface TokenRewrite {
  pattern: RegExp
  slotByLabel: Map<string, number>
}

const LABEL_TOKEN = /\{(kind|Kind|n|i)\}/g
const LABEL_NUMBER = '\\d{1,2}'
const GENERIC_LABEL = 'image\\s*\\d{1,2}'

function slotLabel(template: string, slot: number): string {
  return renderRefLabel({ template, kind: 'image', n: slot })
}

function labelTokenPattern(token: string): string {
  if (token === 'kind' || token === 'Kind') {
    return 'image'
  }

  return LABEL_NUMBER
}

function labelPatternSource(labelTemplate: string): string {
  let source = ''
  let cursor = 0

  for (const match of labelTemplate.matchAll(LABEL_TOKEN)) {
    const index = match.index ?? 0
    const token = match[0].slice(1, -1)

    source += escapeRegExp(labelTemplate.slice(cursor, index))
    source += labelTokenPattern(token)
    cursor = index + match[0].length
  }

  return `${source}${escapeRegExp(labelTemplate.slice(cursor))}`
}

function labelAlternativesSource(labelTemplate: string): string {
  return `(?:${labelPatternSource(labelTemplate)}|${GENERIC_LABEL})`
}

function defaultRefBodyPattern(labelTemplate: string): RegExp {
  const label = labelAlternativesSource(labelTemplate)

  return new RegExp(
    `^blend in (?:the reference|${label}) naturally, match light and perspective\\.?$`,
    'i',
  )
}

function referencePhrasePattern(labelTemplate: string): RegExp {
  const label = labelAlternativesSource(labelTemplate)

  return new RegExp(
    `\\bblend in\\s+(?:the reference|${label})\\s+naturally(?:,\\s*match light and perspective)?\\.?`,
    'gi',
  )
}

interface TokenRewriteParams {
  labelTemplate: string
  slots: readonly number[]
}

function tokenRewriteOf(params: TokenRewriteParams): TokenRewrite | null {
  const { labelTemplate, slots } = params

  if (isEmpty(slots)) {
    return null
  }

  const slotByLabel = new Map<string, number>()

  for (const slot of slots) {
    slotByLabel.set(slotLabel(labelTemplate, slot).toLowerCase(), slot)
  }

  const labels = [...slotByLabel.keys()]
    .map((label) => {
      return escapeRegExp(label)
    })
    .sort((left, right) => {
      return right.length - left.length
    })

  labels.push(GENERIC_LABEL)

  return { pattern: new RegExp(`(@?)(${labels.join('|')})(?!\\d)`, 'gi'), slotByLabel }
}

function genericLabelSlot(label: string): number | null {
  const match = /^image\s*(\d{1,2})$/i.exec(label.trim())

  if (isNil(match)) {
    return null
  }

  const raw = match[1]

  if (isNil(raw)) {
    return null
  }

  return Number(raw)
}

function slotBase(transport: MaskTransport): number {
  if (transport === 'guide') {
    return 3
  }

  return 2
}

function refOrder(areas: readonly RefAreaFields[]): string[] {
  const order: string[] = []

  for (const area of areas) {
    if (isNil(area.refId) || order.includes(area.refId)) {
      continue
    }

    order.push(area.refId)
  }

  return order
}

interface DefaultStoredBodyParams {
  body: string | undefined
  refId: string | null
  labelTemplate: string
}

function isDefaultStoredBody(params: DefaultStoredBodyParams): boolean {
  const { body, refId, labelTemplate } = params
  const trimmed = body?.trim() ?? ''

  if (trimmed === '' || trimmed === MASK_AREA_PLACEHOLDER) {
    return true
  }

  if (isNil(refId)) {
    return false
  }

  return trimmed === MASK_AREA_BLEND_TEXT || defaultRefBodyPattern(labelTemplate).test(trimmed)
}

function cleanBody(text: string): string {
  return text
    .replaceAll(/\s+([,.;:!?])/g, '$1')
    .replaceAll(/\s{2,}/g, ' ')
    .replace(/^[\s,;:]+/, '')
    .replace(/[\s,;:]+$/, '')
    .trim()
}

interface RewriteBodyParams {
  body: string
  tokenMap: Map<number, number | null>
  tokenRewrite: TokenRewrite | null
  isOwnRefRemoved: boolean
  labelTemplate: string
}

function rewriteBody(params: RewriteBodyParams): string {
  const { body, tokenMap, tokenRewrite, isOwnRefRemoved, labelTemplate } = params
  let next = body.trim()

  if (isOwnRefRemoved) {
    next = next.replaceAll(referencePhrasePattern(labelTemplate), ' ')
  }

  if (!isNil(tokenRewrite)) {
    next = next.replaceAll(tokenRewrite.pattern, (whole: string, ...rest: unknown[]) => {
      const [at, label] = rest as [string, string]
      const templateSlot = tokenRewrite.slotByLabel.get(label.toLowerCase())
      let slot = templateSlot ?? null

      if (isNil(templateSlot)) {
        slot = genericLabelSlot(label)
      }

      if (isNil(slot) || !tokenMap.has(slot)) {
        return whole
      }

      const mapped = tokenMap.get(slot)

      if (isNil(mapped)) {
        return ' '
      }

      if (isNil(templateSlot)) {
        return `${at}${label.replace(/\d{1,2}/, String(mapped))}`
      }

      return `${at}${slotLabel(labelTemplate, mapped)}`
    })
  }

  return cleanBody(next)
}

/**
 * Rewrites stored area bodies after refs are unlinked, removed or renumbered.
 */
export function rewriteRefAreaPrompts<T extends RefAreaFields>(
  params: RewriteRefAreaPromptsParams<T>,
): T[] {
  const { oldAreas, newAreas, transport, labelTemplate } = params
  const base = slotBase(transport)
  const oldOrder = refOrder(oldAreas)
  const newOrder = refOrder(newAreas)
  const tokenMap = new Map<number, number | null>()

  for (const [index, refId] of oldOrder.entries()) {
    const newIndex = newOrder.indexOf(refId)

    if (newIndex >= 0) {
      tokenMap.set(base + index, base + newIndex)

      continue
    }

    tokenMap.set(base + index, null)
  }

  const tokenRewrite = tokenRewriteOf({ labelTemplate, slots: [...tokenMap.keys()] })

  return newAreas.map((area) => {
    const oldArea = oldAreas.find((entry) => {
      return entry.id === area.id
    })

    if (isNil(oldArea)) {
      return area
    }

    const isOwnRefRemoved = !isNil(oldArea.refId) && !newOrder.includes(oldArea.refId)
    const oldPrompt = oldArea.prompt

    if (isDefaultStoredBody({ body: oldPrompt, refId: oldArea.refId, labelTemplate })) {
      if (isNil(oldArea.refId)) {
        return { ...area, prompt: oldPrompt }
      }

      return { ...area, prompt: '' }
    }

    const next = rewriteBody({
      body: oldPrompt ?? '',
      tokenMap,
      tokenRewrite,
      isOwnRefRemoved,
      labelTemplate,
    })

    return { ...area, prompt: next }
  })
}
