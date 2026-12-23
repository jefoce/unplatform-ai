'use client'

import { type RefObject } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { EnginePacksResponse, EnginePackView } from '@/core/engines/engine-types'
import type { EngineDeviceSetting } from '@/core/settings/engine-device'
import { SYSTEM_CAPABILITIES_KEY } from '@/lib/api/swr-keys'
import { fetchSystemCapabilities } from '@/lib/api/system'
import { OptionPopover } from '@/ui/OptionPopover'

import {
  type EngineDeviceChoice,
  engineDeviceControls,
  findCurrentChoice,
} from './engine-device-options'
import { EngineDeviceReason } from './EngineDeviceReason'
import { EnginePackList } from './EnginePackList'
import { useEnginePacks } from './use-engine-packs'
import type { SettingsDraft } from './use-settings-draft'

const CUDA_PACK_ID = 'onnxruntime-cuda'

interface EngineSectionProps {
  sectionRef: RefObject<HTMLElement | null>
  draft: SettingsDraft
}

function hasActivePack(engineData: EnginePacksResponse | undefined): boolean {
  if (isNil(engineData)) {
    return false
  }

  return engineData.packs.some((pack) => {
    if (pack.id !== CUDA_PACK_ID) {
      return false
    }

    return pack.state === 'downloading' || pack.state === 'verifying'
  })
}

function deviceChoiceFor(
  choices: readonly EngineDeviceChoice[],
  id: string,
): EngineDeviceSetting | null {
  const next = choices.find((choice) => {
    return choice.id === id
  })

  if (isNil(next)) {
    return null
  }

  return next.setting
}

/**
 * Engine device picker and GPU engine packs inside the settings modal.
 */
export function EngineSection(props: EngineSectionProps) {
  const { sectionRef, draft } = props
  const setting = draft.engine.value

  const { data: capabilities } = useSWR(SYSTEM_CAPABILITIES_KEY, fetchSystemCapabilities, {
    revalidateOnFocus: false,
  })

  const controller = useEnginePacks()
  const engineData = controller.data
  const controls = engineDeviceControls(capabilities?.platform, engineData)
  const current = findCurrentChoice(controls.choices, setting)

  const ids = controls.choices.map((choice) => {
    return choice.id
  })

  const labels = Object.fromEntries(
    controls.choices.map((choice) => {
      return [choice.id, choice.label]
    }),
  )

  const handleDeviceChange = (id: string) => {
    const next = deviceChoiceFor(controls.choices, id)

    if (!isNil(next)) {
      draft.engine.onChange(next)
    }
  }

  const handleDownloadPack = (): void => {
    void controller.start(CUDA_PACK_ID)
  }

  let isSupported: boolean | undefined
  let packViews: EnginePackView[] = []

  if (!isNil(engineData)) {
    isSupported = engineData.supported
    packViews = engineData.packs
  }

  return (
    <section ref={sectionRef} data-engine-section className="space-y-3">
      <div className="space-y-1">
        <h3 className="text-xs font-semibold tracking-wide text-fg-2 uppercase">Engine</h3>
        <p className="text-xxs text-fg-3">Device the built-in tools run on.</p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-fg-2">Device</span>
        <OptionPopover
          label="Device"
          options={ids}
          labels={labels}
          value={current.id}
          onValueChange={handleDeviceChange}
          optionDisabled={controls.optionDisabled}
          optionReason={controls.optionReason}
          optionDetail={controls.optionDetail}
        />
      </div>
      {!isNil(controls.reasonProbe) && (
        <EngineDeviceReason
          probe={controls.reasonProbe}
          isDownloading={hasActivePack(engineData)}
          onDownload={handleDownloadPack}
        />
      )}
      {setting.device !== 'auto' && (
        <p className="text-xxs text-fg-3">
          Falls back to CPU when the chosen device is unavailable.
        </p>
      )}
      <div className="space-y-2">
        <h4 className="text-xs font-medium text-fg-2">Engine packs</h4>
        <EnginePackList
          isSupported={isSupported}
          packs={packViews}
          isLoading={controller.isLoading}
          hasError={!isNil(controller.error)}
          onDownload={controller.start}
          onCancel={controller.cancel}
          onDelete={controller.remove}
        />
      </div>
    </section>
  )
}
