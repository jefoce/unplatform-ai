'use client'

import { useMemo } from 'react'
import { isEmpty } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { editReasonOf } from '@/core/catalog'
import { getPreset } from '@/core/presets'
import { validateInputDetails, validateSettings } from '@/core/validation/video'
import { useSecrets } from '@/features/settings/use-secrets'
import { useModelEntry } from '@/lib/api/catalog'
import { useRemoteStatus } from '@/lib/api/remote'

import { useGeneratorStore } from '../store/store'
import { useProviderReady } from '../use-provider-ready'

/** Draft input and validation for the active preset. */
export function usePanelDraft() {
  const input = useGeneratorStore(
    useShallow((state) => {
      return {
        presetId: state.presetId,
        tab: state.tab,
        prompt: state.prompts[state.tab],
        audio: state.audio,
        duration: state.duration,
        aspectRatio: state.aspectRatio,
        resolution: state.resolution,
        quality: state.quality,
        frames: state.frames,
        references: state.references,
        editSource: state.editSource,
        seed: state.seed,
      }
    }),
  )

  const uploadsById = useGeneratorStore((state) => {
    return state.uploadsById
  })

  const setPrompt = useGeneratorStore((state) => {
    return state.setPrompt
  })

  const activeCount = useGeneratorStore((state) => {
    return state.activeCount
  })

  const preset = getPreset(input.presetId)
  const isRemoteConfigured = useRemoteStatus()
  const entry = useModelEntry(input.presetId)
  const modelStatus = entry?.status ?? 'unverified'
  const modelReason = entry?.reason ?? null
  const editReason = editReasonOf(entry)
  const { status: secrets } = useSecrets()
  const provider = useProviderReady(input.presetId, 'video')
  const isKeyMissing = provider.isKeyMissing
  const isSecretsFailed = !isEmpty(secrets?.loadError)

  const ctx = useMemo(() => {
    return {
      activeCount,
      remoteConfigured: isRemoteConfigured,
      modelStatus,
      modelReason,
      editReason,
    }
  }, [activeCount, isRemoteConfigured, modelStatus, modelReason, editReason])

  const details = useMemo(() => {
    return validateInputDetails({ input, uploads: uploadsById, preset, ctx })
  }, [input, uploadsById, preset, ctx])

  const validation = details.validation

  const settingsValidation = useMemo(() => {
    return validateSettings({ input, uploads: uploadsById, preset, ctx })
  }, [input, uploadsById, preset, ctx])

  return {
    validation,
    settingsValidation,
    providerError: details.reasons.provider,
    referenceError: details.reasons.reference,
    settingsError: details.reasons.settings,
    promptError: details.reasons.prompt,
    framesError: details.reasons.frames,
    referencesError: details.reasons.references,
    mentionsError: details.reasons.mentions,
    limitError: details.reasons.limit,
    clipLimitError: details.reasons.clipLimit ?? null,
    isKeyMissing,
    isSecretsFailed,
    provider,
    entry,
    prompt: input.prompt,
    setPrompt,
  }
}
