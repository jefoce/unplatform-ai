// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { getPreset, setRuntimeVideoPresets } from '@/core/presets'
import type { VideoPreset } from '@/core/presets/video/types'
import { videoBadgeText } from '@/features/generator/model/picker-groups'
import { SettingsRow } from '@/features/generator/panel/SettingsRow'
import { useGeneratorStore } from '@/features/generator/store/store'

const BASE = getPreset('wan-3.0')
const ID = 'custom.cu1.fixed-length'

/** Selects a custom model and shows its settings. */
function showSettings(isFixed: boolean): VideoPreset {
  const duration = { min: 1, max: 10, default: 5, isFixed }
  const preset: VideoPreset = { ...BASE, id: ID, family: 'custom', duration }

  setRuntimeVideoPresets([preset])
  useGeneratorStore.setState({ presetId: ID, duration: 5 })
  render(<SettingsRow />)

  return preset
}

afterEach(() => {
  cleanup()
  useGeneratorStore.setState({ presetId: BASE.id })
  setRuntimeVideoPresets([])
})

describe('a model that sets the video length itself', () => {
  it('shows no length control and no length range, and keeps the other settings', () => {
    const preset = showSettings(true)

    expect(screen.queryByRole('button', { name: /^Duration/ })).toBeNull()
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0)
    expect(videoBadgeText(preset, preset.defaultAspectRatio).durationText).toBeNull()
  })

  it('shows both when the length can be changed', () => {
    const preset = showSettings(false)

    expect(screen.getByRole('button', { name: /^Duration/ })).toBeTruthy()
    expect(videoBadgeText(preset, preset.defaultAspectRatio).durationText).toBe('5-10s')
  })
})
