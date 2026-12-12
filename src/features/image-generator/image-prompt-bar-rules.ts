import { isNil } from 'lodash-es'

import type { MaskDoc } from '@/core/mask/areas'
import { maskTransportForPreset } from '@/core/mask/images'
import { MASK_AREA_PLACEHOLDER } from '@/core/mask/prompt'
import type { MaskTransport } from '@/core/mask/transport'
import type { ImagePreset } from '@/core/presets/image/types'
import { issueText, type ValidationIssue } from '@/core/validation/common'

import { imageCountBlockReason } from './preset'

interface PromptErrorParams {
  providerReason: string | null
  issue: ValidationIssue | undefined
  isAtLimit: boolean
  limitMessage: string
  countBlock: string | null
}

interface MaskCountBlockParams {
  preset: ImagePreset
  primaryImageId: string | null | undefined
  doc: MaskDoc | null
  refCount: number
}

export function maskCountBlock(params: MaskCountBlockParams): string | null {
  const { preset, primaryImageId, doc, refCount } = params

  if (isNil(primaryImageId)) {
    return null
  }

  let areaCount = 0

  if (!isNil(doc)) {
    areaCount = doc.areas.length
  }

  return imageCountBlockReason({ preset, refCount, areaCount })
}

interface MaskAreaBlockParams {
  prompt: string
  transport: MaskTransport
}

/**
 * First area still holding the placeholder, as a short hint.
 * Native areas ship their line inside the mask, so an empty one is left out.
 */
export function maskAreaBlock(params: MaskAreaBlockParams): string | null {
  const { prompt, transport } = params

  if (transport === 'native-areas') {
    return null
  }

  for (const [index, line] of prompt.split('\n').entries()) {
    if (!line.includes(MASK_AREA_PLACEHOLDER)) {
      continue
    }

    const match = /^Area (\d+) \(/.exec(line.trim())
    let number = index + 1

    if (!isNil(match)) {
      number = Number(match[1])
    }

    return `Describe area ${number}`
  }

  return null
}

interface MaskBlockReasonParams {
  preset: ImagePreset
  doc: MaskDoc | null
  prompt: string
  countBlock: string | null
}

/**
 * Combined mask block: the reference cap first, then an unwritten area.
 */
export function maskBlockReason(params: MaskBlockReasonParams): string | null {
  const { preset, doc, prompt, countBlock } = params

  if (!isNil(countBlock)) {
    return countBlock
  }

  const transport = maskTransportForPreset(preset, doc?.areas.length ?? 0)

  return maskAreaBlock({ prompt, transport })
}

interface MaskBlockedParams {
  issueCount: number
  isProviderReady: boolean
  isAtLimit: boolean
  countBlock: string | null
}

export function isMaskBlocked(params: MaskBlockedParams): boolean {
  const { issueCount, isProviderReady, isAtLimit, countBlock } = params

  if (issueCount > 0) {
    return true
  }

  if (!isProviderReady) {
    return true
  }

  if (isAtLimit) {
    return true
  }

  return !isNil(countBlock)
}

function issueMessage(issue?: ValidationIssue): string | undefined {
  if (isNil(issue)) {
    return undefined
  }

  return issueText(issue)
}

export function promptError(params: PromptErrorParams): string | undefined {
  const { providerReason, issue, isAtLimit, limitMessage, countBlock } = params

  if (!isNil(providerReason)) {
    return providerReason
  }

  if (!isNil(countBlock)) {
    return countBlock
  }

  if (isAtLimit) {
    return limitMessage
  }

  return issueMessage(issue)
}

interface MaskReferenceIdsParams {
  references: string[]
  maskPrimaryImageId: string | null
  maskRefIds: string[]
}

export function maskReferenceIds(params: MaskReferenceIdsParams): string[] {
  const { references, maskPrimaryImageId, maskRefIds } = params
  const ids = [...references, ...maskRefIds]

  if (!isNil(maskPrimaryImageId)) {
    ids.push(maskPrimaryImageId)
  }

  return ids
}
