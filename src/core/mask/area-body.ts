import { isNil } from 'lodash-es'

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
}

const DEFAULT_REF_BODY =
  /^blend in (?:the reference|image\s*\d+) naturally, match light and perspective\.?$/i

const REFERENCE_PHRASE =
  /\bblend in\s+(?:the reference|image\s*\d+)\s+naturally(?:,\s*match light and perspective)?\.?/gi

const IMAGE_TOKEN = /(@?)([Ii]mage)(\s?)(\d{1,2})\b/g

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

function isDefaultStoredBody(body: string | undefined, refId: string | null): boolean {
  const trimmed = body?.trim() ?? ''

  if (trimmed === '' || trimmed === MASK_AREA_PLACEHOLDER) {
    return true
  }

  if (isNil(refId)) {
    return false
  }

  return trimmed === MASK_AREA_BLEND_TEXT || DEFAULT_REF_BODY.test(trimmed)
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
  isOwnRefRemoved: boolean
}

function rewriteBody(params: RewriteBodyParams): string {
  const { body, tokenMap, isOwnRefRemoved } = params
  let next = body.trim()

  if (isOwnRefRemoved) {
    next = next.replaceAll(REFERENCE_PHRASE, ' ')
  }

  next = next.replaceAll(IMAGE_TOKEN, (whole: string, ...rest: unknown[]) => {
    const [at, word, space, raw] = rest as [string, string, string, string]
    const slot = Number(raw)

    if (!tokenMap.has(slot)) {
      return whole
    }

    const mapped = tokenMap.get(slot)

    if (isNil(mapped)) {
      return ' '
    }

    return `${at}${word}${space}${String(mapped)}`
  })

  return cleanBody(next)
}

/**
 * Rewrites stored area bodies after refs are unlinked, removed or renumbered.
 */
export function rewriteRefAreaPrompts<T extends RefAreaFields>(
  params: RewriteRefAreaPromptsParams<T>,
): T[] {
  const { oldAreas, newAreas, transport } = params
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

  return newAreas.map((area) => {
    const oldArea = oldAreas.find((entry) => {
      return entry.id === area.id
    })

    if (isNil(oldArea)) {
      return area
    }

    const isOwnRefRemoved = !isNil(oldArea.refId) && !newOrder.includes(oldArea.refId)
    const oldPrompt = oldArea.prompt

    if (isDefaultStoredBody(oldPrompt, oldArea.refId)) {
      if (isNil(oldArea.refId)) {
        return { ...area, prompt: oldPrompt }
      }

      return { ...area, prompt: '' }
    }

    const next = rewriteBody({
      body: oldPrompt ?? '',
      tokenMap,
      isOwnRefRemoved,
    })

    return { ...area, prompt: next }
  })
}
