'use client'

import { useState } from 'react'
import { isEqual, isNil } from 'lodash-es'
import useSWR from 'swr'

import { DEFAULT_ENGINE_DEVICE, type EngineDeviceSetting } from '@/core/settings/engine-device'
import { fetchEngineDevice, saveEngineDevice } from '@/lib/api/settings'
import { ENGINE_DEVICE_KEY } from '@/lib/api/swr-keys'
import { useGlassStore } from '@/lib/glass-store'
import { platform } from '@/lib/platform'
import { useUpdateStore } from '@/lib/update-store'

interface UseSettingsExtrasDraftParams {
  isOpen: boolean
}

export interface EngineDraft {
  value: EngineDeviceSetting
  onChange: (setting: EngineDeviceSetting) => void
}

export interface SettingsExtrasDraft {
  engine: EngineDraft
  isDirty: boolean
  commit: () => Promise<void>
  reset: () => void
}

/**
 * Draft state and commit actions for the engine device, glass level and
 * automatic update checks.
 */
export function useSettingsExtrasDraft(params: UseSettingsExtrasDraftParams): SettingsExtrasDraft {
  const { isOpen } = params
  const [engineDraft, setEngineDraft] = useState<EngineDeviceSetting | null>(null)

  const engineKey = isOpen ? ENGINE_DEVICE_KEY : null

  const { data: engineSaved, mutate: mutateEngine } = useSWR(engineKey, fetchEngineDevice, {
    revalidateOnFocus: false,
  })

  const glassPreview = useGlassStore((state) => {
    return state.previewLevel
  })

  const glassSaved = useGlassStore((state) => {
    return state.level
  })

  const isAutoCheckSaved = useUpdateStore((state) => {
    return state.appInfo?.autoCheck ?? null
  })

  const isAutoCheckDraft = useUpdateStore((state) => {
    return state.autoCheckDraft
  })

  const engineBaseline = engineSaved ?? DEFAULT_ENGINE_DEVICE
  const engineValue = engineDraft ?? engineBaseline
  const isEngineDirty = !isEqual(engineValue, engineBaseline)
  const isGlassDirty = !isNil(glassPreview) && glassPreview !== glassSaved

  const isAutoCheckDirty =
    !isNil(isAutoCheckDraft) && !isNil(isAutoCheckSaved) && isAutoCheckDraft !== isAutoCheckSaved

  const commit = async (): Promise<void> => {
    if (isEngineDirty) {
      const saved = await saveEngineDevice(engineValue)

      await mutateEngine(saved, { revalidate: false })
    }

    if (isGlassDirty && !isNil(glassPreview)) {
      useGlassStore.getState().setLevel(glassPreview)
    }

    if (isAutoCheckDirty && !isNil(isAutoCheckDraft)) {
      await platform.setAutoCheck(isAutoCheckDraft)
      useUpdateStore.getState().setAutoCheckValue(isAutoCheckDraft)
    }
  }

  const reset = (): void => {
    setEngineDraft(null)
    useGlassStore.getState().setPreviewLevel(null)
    useUpdateStore.getState().setAutoCheckDraft(null)
  }

  const handleEngineChange = (setting: EngineDeviceSetting): void => {
    setEngineDraft(setting)
  }

  return {
    engine: { value: engineValue, onChange: handleEngineChange },
    isDirty: isEngineDirty || isGlassDirty || isAutoCheckDirty,
    commit,
    reset,
  }
}
