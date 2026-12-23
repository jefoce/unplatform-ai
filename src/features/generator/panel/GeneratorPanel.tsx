'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { compact, isNil, noop } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { getPreset } from '@/core/presets'
import { isPriceVisibleFor } from '@/core/pricing/visibility'
import type { FriendlyError } from '@/core/provider-errors/types'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { resolveSubmitError } from '@/core/validation/submit-error'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { GenerateButton } from '@/features/shared/GenerateButton'
import { usePromptBadgeError } from '@/features/shared/use-prompt-badge-error'
import { priceReasonOf, useSubmitGate } from '@/features/shared/use-submit-gate'
import { useUploadsRefresh } from '@/lib/use-uploads-refresh'

import { AudioTrackSlot } from '../frames/AudioTrackSlot'
import { FrameSlots } from '../frames/FrameSlots'
import { useGenerate } from '../generate/use-generate'
import { usePanelPrice } from '../generate/use-panel-price'
import { useToolRunState } from '../generate/use-tool-run-state'
import { ModelPicker } from '../model/ModelPicker'
import { ReferencesBox } from '../references/ReferencesBox'
import { useGeneratorStore } from '../store/store'
import { ModeTabs } from './ModeTabs'
import { errorTextForButton } from './panel-error'
import { PanelHeader } from './PanelHeader'
import { PanelPrompt } from './PanelPrompt'
import { SettingsRow } from './SettingsRow'
import { usePanelDraft } from './use-panel-draft'
import { useVideoToolBar } from './use-video-tool-bar'
import { useVideoToolModeStore } from './video-tool-mode-store'
import { VideoToolAction } from './VideoToolAction'
import { VideoToolMode } from './VideoToolMode'
import { VideoToolSettings } from './VideoToolSettings'

const emptySubscribe = () => {
  return noop
}

const getMounted = () => {
  return true
}

const getUnmounted = () => {
  return false
}

/**
 * Content height, capped by the history column so nothing is cut off.
 */
const PANEL_CLASSES = 'flex max-h-full min-h-0 flex-col overflow-hidden rounded-panel'

type PanelDraft = ReturnType<typeof usePanelDraft>

function toolRunLabel(toolKind: ToolKind | null): string {
  if (isNil(toolKind)) {
    return ''
  }

  return TOOL_CATALOG[toolKind].verb
}

function isPanelReady(draft: PanelDraft): boolean {
  return draft.validation.ok && draft.provider.isReady && !draft.isSecretsFailed
}

interface PanelSubmitErrorParams {
  draft: PanelDraft
  gateReason: string | null
  submitError: FriendlyError | null
}

function panelSubmitError(params: PanelSubmitErrorParams) {
  const { draft, gateReason, submitError } = params

  return resolveSubmitError({
    provider: draft.provider.reason ?? draft.providerError,
    reference: draft.referenceError,
    settings: draft.settingsError,
    prompt: draft.promptError,
    frames: draft.framesError,
    references: draft.referencesError,
    mentions: draft.mentionsError,
    mask: null,
    limit: draft.limitError,
    price: priceReasonOf(gateReason),
    submit: submitError,
  })
}

/** Left generate panel: tabs, prompt, settings, warnings, generate. */
/* eslint-disable-next-line max-lines-per-function -- one panel owns its draft, price and gate */
export function GeneratorPanel() {
  const draft = usePanelDraft()

  const enterVideoTool = useVideoToolModeStore((state) => {
    return state.enter
  })

  const exitVideoTool = useVideoToolModeStore((state) => {
    return state.exit
  })

  const videoTool = useVideoToolBar()
  const toolKind = videoTool.toolKind
  const isReady = isPanelReady(draft)

  const {
    price,
    listPrice,
    isApproximate,
    isLearned,
    isLoading: isPriceLoading,
  } = usePanelPrice(
    draft.settingsValidation.ok && !draft.isSecretsFailed && !draft.provider.isEndpointChecking,
  )

  const gate = useSubmitGate({
    isValid: draft.validation.ok,
    isReady: draft.provider.isReady && !draft.isSecretsFailed,
    isAtLimit: false,
    isPriceLoading,
    price,
  })

  const isPriceVisible = isPriceVisibleFor(draft.entry, price)
  const learnedHint = isLearned ? 'Based on your last run' : null

  const {
    generate,
    isGenerating,
    error: submitError,
  } = useGenerate({
    canSubmit: gate.canSubmit,
  })

  const error = panelSubmitError({
    draft,
    gateReason: gate.reason,
    submitError,
  })

  const buttonError = errorTextForButton(error)

  const toolRun = useToolRunState({
    toolKind,
    recordId: videoTool.recordId,
    label: toolRunLabel(toolKind),
  })

  const isMounted = useSyncExternalStore(emptySubscribe, getMounted, getUnmounted)

  const { tab, frames, references, upsertUploads, presetId, setPreset } = useGeneratorStore(
    useShallow((state) => {
      return {
        tab: state.tab,
        frames: state.frames,
        references: state.references,
        upsertUploads: state.upsertUploads,
        presetId: state.presetId,
        setPreset: state.setPreset,
      }
    }),
  )

  const isUploadsLoading = useUploadsRefresh({
    ids: compact([frames.start, frames.end, frames.audio, ...references]),
    upsert: upsertUploads,
    revalidateKey: presetId,
  })

  const { shownError: promptError, markSubmitAttempt } = usePromptBadgeError({
    error,
    prompt: draft.prompt,
    scopeKey: tab,
  })

  const handleSubmit = useCallback((): void => {
    markSubmitAttempt()

    if (gate.canSubmit) {
      void generate()
    }
  }, [gate.canSubmit, generate, markSubmitAttempt])

  const handlePanelRef = useCallback((element: HTMLDivElement | null) => {
    if (isNil(element)) {
      return
    }

    return registerPickerAnchor('generator', element)
  }, [])

  if (!isMounted) {
    return <div className="h-full" />
  }

  const isFrames = tab === 'frames'
  const hasFrameSlots = getPreset(presetId).frames.start

  if (!isNil(toolKind)) {
    const handleSelectVideoPreset = (id: string): void => {
      exitVideoTool()
      setPreset(id)
    }

    return (
      <div ref={handlePanelRef} data-video-tool-mode="" className={PANEL_CLASSES}>
        <div
          id="generator-panel"
          data-generator-panel
          className="min-h-0 flex-1 overflow-y-auto px-2 pt-3"
        >
          <PanelHeader isKeyMissing={draft.isKeyMissing} />
          <VideoToolMode tool={videoTool} />
          <ModelPicker
            variant="panel"
            kind="video"
            activeTool={toolKind}
            selectedId={presetId}
            toolError={toolRun.message}
            onSelect={handleSelectVideoPreset}
            onSelectTool={enterVideoTool}
          />
          <VideoToolSettings toolKind={toolKind} />
        </div>
        <div className="px-2 py-3" data-generate-footer="">
          <VideoToolAction
            priceUsd={videoTool.priceUsd}
            isDisabled={videoTool.isDisabled}
            onRun={videoTool.run}
          />
        </div>
      </div>
    )
  }

  return (
    <div ref={handlePanelRef} className={PANEL_CLASSES}>
      <div
        id="generator-panel"
        data-generator-panel
        className="min-h-0 flex-1 overflow-y-auto px-2 pt-3"
      >
        <PanelHeader isKeyMissing={draft.isKeyMissing} />
        <ModeTabs />
        {isFrames && hasFrameSlots && (
          <div data-frame-area className="mb-4">
            <div className="h-36">
              <FrameSlots />
            </div>
          </div>
        )}
        <AudioTrackSlot />
        {!isFrames && (
          <div className="mb-4">
            <ReferencesBox isUploadsLoading={isUploadsLoading} />
          </div>
        )}
        <PanelPrompt
          value={draft.prompt}
          onChange={draft.setPrompt}
          onSubmit={handleSubmit}
          warnings={draft.validation.warnings}
          error={promptError}
        />
        <ModelPicker
          quote={{ usd: price, listUsd: listPrice }}
          priceHint={learnedHint}
          onSelectTool={enterVideoTool}
        />
        <SettingsRow />
      </div>
      <div className="px-2 py-3" data-generate-footer="">
        <GenerateButton
          demo={{ kind: 'video' }}
          onGenerate={handleSubmit}
          isGenerating={isGenerating}
          isPriceLoading={isPriceLoading}
          disabled={!isReady}
          error={buttonError}
          price={price}
          listPrice={listPrice}
          priceFlags={{ isVisible: isPriceVisible, isApproximate, isLearned }}
        />
      </div>
    </div>
  )
}
