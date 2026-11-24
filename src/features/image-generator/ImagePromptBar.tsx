'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { IMAGE_MAX_ACTIVE } from '@/core/constants'
import type { MaskDoc } from '@/core/mask/areas'
import type { ImagePreset } from '@/core/presets/image/types'
import { isPriceVisibleFor } from '@/core/pricing/visibility'
import { issueText, type ValidationIssue } from '@/core/validation/common'
import { imageWarnings, validateImagePrompt, validateImageSettings } from '@/core/validation/image'
import { GenerateButton } from '@/features/generator/generate/GenerateButton'
import { isPriceReason, useSubmitGate } from '@/features/generator/generate/use-submit-gate'
import { useProviderReady } from '@/features/generator/use-provider-ready'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { useModelEntry } from '@/lib/api/catalog'

import { imageCountBlockReason } from './image-count-block'
import { ImagePromptControls } from './ImagePromptControls'
import { ImageReferences } from './ImageReferences'
import { maskRefIdsOf } from './mask-doc'
import { currentImagePreset } from './preset'
import { useImageGeneratorStore } from './store'
import { useImageEstimate } from './use-image-estimate'
import { useImageSubmit } from './use-image-submit'
import { useImageUploadsRefresh } from './use-image-uploads-refresh'
import { useMaskApplyRequest } from './use-mask-apply-request'
import { useMaskDraft } from './use-mask-draft'
import { useMaskPrimaryRequest } from './use-mask-primary-request'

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

function maskCountBlock(params: MaskCountBlockParams): string | null {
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

function isMaskBlocked(params: MaskBlockedParams): boolean {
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

function promptError(params: PromptErrorParams): string | undefined {
  const { providerReason, issue, isAtLimit, limitMessage, countBlock } = params

  if (!isNil(countBlock)) {
    return countBlock
  }

  if (isAtLimit) {
    return limitMessage
  }

  return providerReason ?? issueMessage(issue)
}

function issueMessage(issue?: ValidationIssue): string | undefined {
  if (isNil(issue)) {
    return undefined
  }

  return issueText(issue)
}

interface MaskReferenceIdsParams {
  references: string[]
  maskPrimaryImageId: string | null
  maskRefIds: string[]
}

function maskReferenceIds(params: MaskReferenceIdsParams): string[] {
  const { references, maskPrimaryImageId, maskRefIds } = params
  const ids = [...references, ...maskRefIds]

  if (!isNil(maskPrimaryImageId)) {
    ids.push(maskPrimaryImageId)
  }

  return ids
}

interface ImagePromptBarProps {
  activeCount: number
}

/**
 * Floating bottom-center prompt bar for the image workspace.
 */
/* eslint-disable-next-line max-lines-per-function -- one prompt bar owns its draft, estimate and gate */
export function ImagePromptBar(props: ImagePromptBarProps) {
  const { activeCount } = props
  const barRef = useRef<HTMLDivElement>(null)

  useMaskPrimaryRequest()
  useMaskApplyRequest()
  useMaskDraft()

  useEffect(() => {
    const element = barRef.current

    if (isNil(element)) {
      return
    }

    return registerPickerAnchor('image-prompt', element)
  }, [])

  const draft = useImageGeneratorStore(
    useShallow((state) => {
      return {
        presetId: state.presetId,
        prompt: state.prompt,
        count: state.count,
        aspectRatio: state.aspectRatio,
        resolution: state.resolution,
        quality: state.quality,
        background: state.background,
        seed: state.seed,
        references: state.references,
        maskPrimaryImageId: state.maskPrimaryImageId,
        maskDoc: state.maskDoc,
      }
    }),
  )

  const maskRefIds = maskRefIdsOf(draft.maskDoc)

  const referenceIds = maskReferenceIds({
    references: draft.references,
    maskPrimaryImageId: draft.maskPrimaryImageId ?? null,
    maskRefIds,
  })

  const isUploadsLoading = useImageUploadsRefresh(referenceIds)

  const preset = currentImagePreset(draft.presetId)
  const input = { ...draft }

  const settingsIssues = validateImageSettings(preset, input)
  const issues = [...settingsIssues, ...validateImagePrompt(preset, input.prompt)]
  const warnings = imageWarnings(preset, input)

  const blocking = issues.filter((issue) => {
    return !warnings.some((warning) => {
      return warning.type === 'text' && issue.type === 'text' && warning.text === issue.text
    })
  })

  const provider = useProviderReady(draft.presetId, 'image')
  const entry = useModelEntry(draft.presetId)
  const isAtLimit = activeCount >= IMAGE_MAX_ACTIVE

  const countBlock = maskCountBlock({
    preset,
    primaryImageId: draft.maskPrimaryImageId,
    doc: draft.maskDoc,
    refCount: maskRefIds.length,
  })

  const isBlocked = isMaskBlocked({
    issueCount: issues.length,
    isProviderReady: provider.isReady,
    isAtLimit,
    countBlock,
  })

  const isDisabled = isBlocked
  const isSettingsValid = settingsIssues.length === 0
  const [first] = blocking.length > 0 ? blocking : warnings
  const limitMessage = `${IMAGE_MAX_ACTIVE} images already generating. Wait for one to finish.`

  const promptReason = promptError({
    providerReason: provider.reason,
    issue: first,
    isAtLimit,
    limitMessage,
    countBlock,
  })

  const estimate = useImageEstimate(isSettingsValid && !provider.isEndpointChecking)
  const priceUsd = estimate.usd ?? 0
  const isPriceVisible = isPriceVisibleFor(entry, priceUsd)

  const gate = useSubmitGate({
    isValid: !isBlocked,
    isReady: provider.isReady,
    isAtLimit,
    isPriceLoading: estimate.isLoading,
    price: estimate.usd,
    limitMessage,
  })

  let error = promptReason

  if (isNil(error) && isPriceReason(gate.reason)) {
    error = gate.reason ?? undefined
  }

  const submission = useImageSubmit({ canSubmit: gate.canSubmit })

  const handleGenerate = (): void => {
    if (gate.canSubmit) {
      void submission.submit()
    }
  }

  return (
    <div
      data-image-prompt-bar
      data-landmark="image-prompt-bar"
      className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
    >
      <div ref={barRef} className="w-full max-w-220" data-landmark="prompt-bar-shell">
        <div
          className="rounded-panel glass p-1 shadow-[0_32px_24px_rgba(0,0,0,0.15)]"
          data-landmark="prompt-bar-surface"
        >
          <div
            className="flex flex-col gap-3 rounded-2xl glass-control p-3"
            data-landmark="prompt-bar-body"
          >
            <ImageReferences isUploadsLoading={isUploadsLoading} />

            <div className="flex min-w-0 items-end gap-3" data-landmark="prompt-row">
              <ImagePromptControls preset={preset} onSubmit={handleGenerate} warnings={warnings} />

              <GenerateButton
                variant="compact"
                onGenerate={handleGenerate}
                isGenerating={submission.isSubmitting}
                isPriceLoading={estimate.isLoading}
                disabled={isDisabled}
                error={error}
                price={estimate.usd}
                isPriceVisible={isPriceVisible}
                isApproximate={estimate.isApproximate}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
