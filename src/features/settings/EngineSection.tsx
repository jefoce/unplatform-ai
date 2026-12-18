'use client'

import { type RefObject } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'

import { DEFAULT_ENGINE_DEVICE, type EngineDeviceSetting } from '@/core/settings/engine-device'
import { SYSTEM_CAPABILITIES_KEY } from '@/lib/api/swr-keys'
import { fetchSystemCapabilities } from '@/lib/api/system'
import { OptionPopover } from '@/ui/OptionPopover'

import type { SettingsDraft } from './use-settings-draft'

interface DeviceOption {
  id: string
  label: string
  setting: EngineDeviceSetting
}

const AUTO_OPTION: DeviceOption = { id: 'auto', label: 'Auto', setting: DEFAULT_ENGINE_DEVICE }
const CPU_OPTION: DeviceOption = { id: 'cpu', label: 'CPU', setting: { device: 'cpu' } }

/**
 * Device choices for the platform.
 * A GPU row appears only where the runtime has a provider for it.
 */
function deviceOptions(platform: string | undefined): DeviceOption[] {
  if (platform === 'darwin') {
    return [
      AUTO_OPTION,
      CPU_OPTION,
      { id: 'coreml', label: 'CoreML', setting: { device: 'coreml' } },
    ]
  }

  if (platform === 'win32') {
    return [
      AUTO_OPTION,
      CPU_OPTION,
      { id: 'dml:0', label: 'DirectML GPU 0', setting: { device: 'dml', deviceId: 0 } },
    ]
  }

  return [AUTO_OPTION, CPU_OPTION]
}

interface EngineSectionProps {
  sectionRef: RefObject<HTMLElement | null>
  draft: SettingsDraft
}

/**
 * Engine device picker inside the settings modal.
 */
export function EngineSection(props: EngineSectionProps) {
  const { sectionRef, draft } = props
  const setting = draft.engine.value

  const { data } = useSWR(SYSTEM_CAPABILITIES_KEY, fetchSystemCapabilities, {
    revalidateOnFocus: false,
  })

  const options = deviceOptions(data?.platform)

  const current =
    options.find((option) => {
      return (
        option.setting.device === setting.device && option.setting.deviceId === setting.deviceId
      )
    }) ?? AUTO_OPTION

  const ids = options.map((option) => {
    return option.id
  })

  const labels = Object.fromEntries(
    options.map((option) => {
      return [option.id, option.label]
    }),
  )

  const handleDeviceChange = (id: string) => {
    const next = options.find((option) => {
      return option.id === id
    })

    if (isNil(next)) {
      return
    }

    draft.engine.onChange(next.setting)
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
        />
      </div>
      {setting.device !== 'auto' && (
        <p className="text-xxs text-fg-3">
          Falls back to CPU when the chosen device is unavailable.
        </p>
      )}
    </section>
  )
}
