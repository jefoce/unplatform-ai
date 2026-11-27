import { isNil } from 'lodash-es'

import type { MaskDoc } from '@/core/mask/areas'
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

  if (!isNil(countBlock)) {
    return countBlock
  }

  if (isAtLimit) {
    return limitMessage
  }

  return providerReason ?? issueMessage(issue)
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
