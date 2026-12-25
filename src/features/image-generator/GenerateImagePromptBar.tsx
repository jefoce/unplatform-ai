'use client'

import { useEffect, useRef } from 'react'
import { isEmpty, isNil, isString } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { IMAGE_MAX_ACTIVE } from '@/core/constants'
import { isPriceVisibleFor } from '@/core/pricing/visibility'
import { isLocalPreset } from '@/core/submit-state'
import { validateImageDraftDetails } from '@/core/validation/image'
import { resolveSubmitError } from '@/core/validation/submit-error'
import { useProviderReady } from '@/features/generator/use-provider-ready'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import type { ErrorIndicatorMessage } from '@/features/shared/ErrorIndicatorRow'
import { GenerateButton } from '@/features/shared/GenerateButton'
import { usePromptBadgeError } from '@/features/shared/use-prompt-badge-error'
import { priceReasonOf, useSubmitGate } from '@/features/shared/use-submit-gate'
import { useModelEntry } from '@/lib/api/catalog'
import { errorTextOf } from '@/lib/submit-error'

import {
  isMaskBlocked,
  maskBlockReason,
  maskCountBlock,
  maskReferenceIds,
} from './image-prompt-bar-rules'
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

interface GenerateImagePromptBarProps {
  activeCount: number
}

function buttonErrorOf(error: ErrorIndicatorMessage | undefined): string | undefined {
  if (isNil(error)) {
    return undefined
  }

  if (isString(error)) {
    return error
  }

  return errorTextOf(error)
}

/**
 * Generation prompt bar for the image workspace.
 */
/* eslint-disable-next-line max-lines-per-function -- one prompt bar owns its draft, estimate and gate */
export function GenerateImagePromptBar(props: GenerateImagePromptBarProps) {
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

  const uploadsById = useImageGeneratorStore((state) => {
    return state.uploadsById
  })

  const isUploadsLoading = useImageUploadsRefresh(referenceIds, draft.presetId)

  const preset = currentImagePreset(draft.presetId)
  const input = { ...draft }

  const details = validateImageDraftDetails({ preset, input, uploads: uploadsById })
  const { issues, settingsIssues, warnings } = details

  const provider = useProviderReady(draft.presetId, 'image')
  const entry = useModelEntry(draft.presetId)
  const isAtLimit = activeCount >= IMAGE_MAX_ACTIVE && !isLocalPreset(draft.presetId)

  const countBlock = maskCountBlock({
    preset,
    primaryImageId: draft.maskPrimaryImageId,
    doc: draft.maskDoc,
    refCount: draft.references.length + maskRefIds.length,
  })

  const maskBlock = maskBlockReason({
    preset,
    doc: draft.maskDoc,
    prompt: draft.prompt,
    countBlock,
  })

  const isBlocked = isMaskBlocked({
    issueCount: issues.length,
    isProviderReady: provider.isReady,
    isAtLimit,
    countBlock: maskBlock,
  })

  const isDisabled = isBlocked
  const isSettingsValid = isEmpty(settingsIssues)
  const limitMessage = `${IMAGE_MAX_ACTIVE} images already generating. Wait for one to finish.`

  const estimate = useImageEstimate(isSettingsValid && !provider.isEndpointChecking)
  const isPriceVisible = isPriceVisibleFor(entry, estimate.usd)
  const priceHint = estimate.isLearned ? 'Based on your last run' : null

  const gate = useSubmitGate({
    isValid: !isBlocked,
    isReady: provider.isReady,
    isAtLimit,
    isPriceLoading: estimate.isLoading,
    price: estimate.usd,
    isPriceUnknown: estimate.isPriceUnknown,
    limitMessage,
  })

  const submission = useImageSubmit({ canSubmit: gate.canSubmit })
  const limitReason = isAtLimit ? limitMessage : null

  const error = resolveSubmitError({
    provider: provider.reason,
    reference: details.reasons.reference,
    settings: details.reasons.settings,
    prompt: details.reasons.prompt,
    frames: null,
    references: details.reasons.references,
    mentions: details.reasons.mentions,
    mask: maskBlock,
    limit: limitReason,
    price: priceReasonOf(gate.reason),
    submit: submission.error,
  })

  const buttonError = buttonErrorOf(error)

  const { shownError: promptError, markSubmitAttempt } = usePromptBadgeError({
    error,
    prompt: draft.prompt,
    scopeKey: 'image',
  })

  const handleGenerate = (): void => {
    markSubmitAttempt()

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
          className="rounded-panel glass p-1 shadow-prompt [--inset:0.25rem] [--r-outer:var(--radius-panel)]"
          data-landmark="prompt-bar-surface"
          data-glass-refract
        >
          <div
            className="@container flex flex-col gap-3 concentric glass-control p-3"
            data-landmark="prompt-bar-body"
          >
            <ImageReferences isUploadsLoading={isUploadsLoading} />

            <ImagePromptControls
              preset={preset}
              onSubmit={handleGenerate}
              warnings={warnings}
              error={promptError}
              priceHint={priceHint}
              quote={{ usd: estimate.usd, listUsd: estimate.listPrice }}
              generate={
                <div className="flex shrink-0 items-center gap-2">
                  <GenerateButton
                    variant="compact"
                    demo={{ kind: 'image' }}
                    onGenerate={handleGenerate}
                    isGenerating={submission.isSubmitting}
                    isPriceLoading={estimate.isLoading}
                    disabled={isDisabled}
                    error={buttonError}
                    price={estimate.usd}
                    listPrice={estimate.listPrice}
                    priceFlags={{
                      isVisible: isPriceVisible,
                      isUnknown: estimate.isPriceUnknown,
                      isApproximate: estimate.isApproximate,
                      isLearned: estimate.isLearned,
                    }}
                  />
                </div>
              }
            />
          </div>
        </div>
      </div>
    </div>
  )
}
