'use client'

import { useCallback, useRef, useState } from 'react'
import { isEmpty, isNil, omit } from 'lodash-es'
import { toast } from 'sonner'

import { missingModelReason } from '@/core/catalog'
import { inputForSubmit } from '@/core/input-for-submit'
import { normalizeForPreset } from '@/core/normalize-input'
import { findPreset, getPreset } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import { errorRulesOf } from '@/core/presets/custom/errors'
import type { FriendlyError } from '@/core/provider-errors/types'
import type { ProviderKindId } from '@/core/providers/types'
import { openSettings } from '@/features/settings/settings-store'
import { confirmMlxMemory, isMlxPreset } from '@/features/shared/confirm-mlx-memory'
import { requestNotifications } from '@/features/shared/request-notifications'
import { refreshCredits } from '@/lib/api/credits'
import { freshPresetReason } from '@/lib/api/endpoints-status'
import { createGeneration } from '@/lib/api/generations'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { errorTextOf, plainError, submitErrorEntry } from '@/lib/submit-error'
import { useAsyncAction } from '@/lib/use-async-action'

import { recordModelSubmitFailure, recordModelSubmitSuccess } from '../model/provider-failing-store'
import { useGeneratorStore } from '../store/store'
import { inputFromState } from '../store/store-draft'
import { cancelGeneration } from './cancel-generation'

interface ShowErrorParams {
  error: FriendlyError
  presetTitle: string
}

/**
 * Shows the plain error with the preset name, plus Settings when the key is
 * missing.
 */
function showError(params: ShowErrorParams): void {
  const { error, presetTitle } = params
  const title = `${presetTitle}: ${errorTextOf(error)}`

  if (!error.raw.includes('key is not set')) {
    toast.error(title)

    return
  }

  toast.error(title, {
    action: {
      label: 'Open Settings',
      onClick: () => {
        openSettings('openrouter')
      },
    },
  })
}

interface GenerateOptions {
  canSubmit?: boolean
}

function recordSubmitError(entry: FriendlyError, modelId: string): void {
  recordModelSubmitFailure({ modelId, kind: entry.kind, reason: entry.title })
}

interface RecordErrorParams {
  error: string | null | undefined
  presetId: string
  provider: ProviderKindId
}

function recordErrorEntry(params: RecordErrorParams): FriendlyError {
  const { error, presetId, provider } = params
  const preset = findPreset(presetId)

  return submitErrorEntry({
    error: new Error(error ?? 'Submit failed'),
    rules: errorRulesOf({ provider, presetId, own: preset?.errors }),
    provider,
    fallback: 'Submit failed',
  })
}

interface StoredError {
  draftKey: string
  error: FriendlyError
}

function currentDraftKey(): string {
  return JSON.stringify(inputFromState(useGeneratorStore.getState()))
}

function errorOf(stored: StoredError | null, draftKey: string): FriendlyError | null {
  if (isNil(stored) || stored.draftKey !== draftKey) {
    return null
  }

  return stored.error
}

function notifyStarted(recordId: string): void {
  toast.success('Generation starts in 10s', {
    action: {
      label: 'Undo',
      onClick: () => {
        return void cancelGeneration(recordId)
      },
    },
  })
}

/** Shows why the draft cannot start and returns the error to keep with it. */
function refusedDraft(reason: string): StoredError {
  toast.error(reason)

  return { draftKey: currentDraftKey(), error: plainError(reason) }
}

/**
 * Submits the draft, refreshes generation lists and credits. Returns the
 * record id.
 */
export function useGenerate(options: GenerateOptions = {}) {
  const { canSubmit = true } = options
  const [storedError, setStoredError] = useState<StoredError | null>(null)
  const resultId = useRef<string | null>(null)

  const draftKey = useGeneratorStore((state) => {
    return JSON.stringify(inputFromState(state))
  })

  const error = errorOf(storedError, draftKey)

  const generation = useAsyncAction(async () => {
    if (!canSubmit) {
      return
    }

    resultId.current = null
    setStoredError(null)

    try {
      const state = useGeneratorStore.getState()
      const fresh = await freshPresetReason(state.presetId)

      if (!isNil(fresh)) {
        setStoredError(refusedDraft(fresh))

        return
      }

      const preset = findPreset(state.presetId)

      if (isNil(preset)) {
        setStoredError(refusedDraft(missingModelReason(state.presetId)))

        return
      }

      const normalized = normalizeForPreset({
        input: inputFromState(state),
        preset,
        uploads: state.uploadsById,
      })

      if (!isEmpty(normalized.notes)) {
        toast(normalized.notes.join(' \u00b7 '))
      }

      useGeneratorStore.setState(omit(normalized.input, 'prompt'))
      requestNotifications()

      const input = inputForSubmit(normalized.input)

      if (isMlxPreset(input.presetId) && !(await confirmMlxMemory(input))) {
        return
      }

      const record = await createGeneration(input, newIdempotencyKey())

      resultId.current = record.id

      if (record.status === 'completed') {
        recordModelSubmitSuccess(record.input.presetId)
      }

      if (record.status === 'failed') {
        const entry = recordErrorEntry({
          error: record.error,
          presetId: record.input.presetId,
          provider: record.provider,
        })

        recordSubmitError(entry, record.input.presetId)
        setStoredError({ draftKey: currentDraftKey(), error: entry })
        showError({ error: entry, presetTitle: record.preset.title })
      } else {
        notifyStarted(record.id)
      }

      await Promise.all([refreshHistoryFeeds(), refreshCredits(true)])
    } catch (caught) {
      const preset = getPreset(useGeneratorStore.getState().presetId)

      const { provider } = primaryBinding(preset)

      const entry = submitErrorEntry({
        error: caught,
        rules: errorRulesOf({ provider, presetId: preset.id, own: preset.errors }),
        provider,
        fallback: 'Request failed',
      })

      recordSubmitError(entry, preset.id)

      resultId.current = null
      setStoredError({ draftKey: currentDraftKey(), error: entry })
      showError({ error: entry, presetTitle: preset.title })
    }
  })

  const generate = useCallback(async (): Promise<string | null> => {
    await generation.run()

    return resultId.current
  }, [generation])

  return { generate, isGenerating: generation.isRunning, error }
}
