'use client'

import { useEffect } from 'react'

import { isOneOf } from '@/core/guards'
import { DEFAULT_VIDEO_PRESET_ID, getPreset } from '@/core/presets'
import { GENERATOR_TABS } from '@/core/schemas/generation-record'
import { useHasEditModels } from '@/lib/api/catalog'
import { SegmentedControl } from '@/ui/SegmentedControl'
import { Tooltip } from '@/ui/Tooltip'

import { useGeneratorStore } from '../store/store'

/** Frames, References and Edit. References is off when the preset has no inputs. */
export function ModeTabs() {
  const tab = useGeneratorStore((state) => {
    return state.tab
  })

  const setTab = useGeneratorStore((state) => {
    return state.setTab
  })

  // Edit has its own model, so References follows the one it left behind.
  const preset = getPreset(
    useGeneratorStore((state) => {
      if (state.tab === 'edit') {
        return state.parked?.presetId ?? DEFAULT_VIDEO_PRESET_ID
      }

      return state.presetId
    }),
  )

  const hasEditModels = useHasEditModels()

  const refs = preset.references
  const isRefsDisabled = refs.image + refs.video + refs.audio === 0

  const handleValueChange = (value: string): void => {
    if (!isOneOf(GENERATOR_TABS, value)) {
      return
    }

    setTab(value)
  }

  useEffect(() => {
    if (isRefsDisabled && tab === 'references') {
      setTab('frames')
    }
  }, [isRefsDisabled, tab, setTab])

  const tooltip = isRefsDisabled ? `Not supported by ${preset.title}` : null

  const options = [
    { value: 'frames', label: 'Frames' },
    { value: 'references', label: 'References', disabled: isRefsDisabled },
  ]

  if (hasEditModels || tab === 'edit') {
    options.push({ value: 'edit', label: 'Edit' })
  }

  return (
    <Tooltip content={tooltip}>
      <span className="mb-4 block">
        <SegmentedControl options={options} value={tab} onChange={handleValueChange} />
      </span>
    </Tooltip>
  )
}
