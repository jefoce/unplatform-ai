// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { isNil } from 'lodash-es'
import { afterEach, describe, expect, it } from 'vitest'

import { getPreset } from '@/core/presets'
import { ModelCustomRow } from '@/features/generator/model/ModelCustomRow'
import { ModelVideoRow } from '@/features/generator/model/ModelVideoRow'
import { type PickerRow, videoBadgeText } from '@/features/generator/model/picker-groups'
import { videoPickerModel } from '@/features/generator/model/video-picker-model'

afterEach(cleanup)

function noop(): void {}

const LONG_DESCRIPTION =
  'A very long model description that should wrap across two lines and then clamp with an ellipsis when it keeps growing.'

const CUSTOM_VIDEO_ROW: PickerRow = {
  id: 'custom.cu1.video',
  title: 'Custom Video',
  icon: 'sparkles',
  description: LONG_DESCRIPTION,
  priceText: '',
  kind: 'custom',
  badge: 'CU1',
  status: 'available',
  reason: null,
  isCustom: true,
  resolutionText: '352-1088p',
  durationText: '4-15s',
  hasAudio: true,
  mediaKind: 'video',
}

describe('videoBadgeText', () => {
  it('uses the same hyphenated format for built-in rows', () => {
    const preset = getPreset('wan-3.0')

    expect(videoBadgeText(preset, preset.defaultAspectRatio)).toEqual({
      resolutionText: '480p-1080p',
      durationText: '5-30s',
    })
  })

  it('drops the duration when the model reports no duration', () => {
    const preset = getPreset('wan-3.0')
    const noDuration = { ...preset, duration: { ...preset.duration, min: 0, max: 0 } }

    expect(videoBadgeText(noDuration, noDuration.defaultAspectRatio).durationText).toBeNull()
  })
})

describe('ModelCustomRow layout', () => {
  it('puts the endpoint badge in the icon tile and the title in the text column', () => {
    render(
      <ModelCustomRow model={CUSTOM_VIDEO_ROW} entry={null} selected={false} onSelect={noop} />,
    )

    const icon = document.querySelector('[data-model-icon]')
    const title = document.querySelector('[data-model-title]')
    const badge = icon?.querySelector('[data-endpoint-badge]')

    expect(icon).not.toBeNull()
    expect(title).not.toBeNull()
    expect(badge?.textContent).toBe('CU1')
    expect(badge?.className).toContain('text-fg')
    expect(badge?.className).not.toContain('bg-hover')
    expect(badge?.className).not.toContain('rounded-chip')
    expect(title?.closest('[data-model-icon]')).toBeNull()

    if (isNil(badge)) {
      throw new Error('The endpoint badge is missing')
    }

    expect(getComputedStyle(badge).fontSize).toBe('11px')
    expect(getComputedStyle(badge).lineHeight).toBe('14px')
    expect(badge.className).toContain('font-medium')
  })
})

describe('ModelCustomRow video badges', () => {
  it('renders resolution, duration and audio badges without a description or references badge', () => {
    render(
      <ModelCustomRow model={CUSTOM_VIDEO_ROW} entry={null} selected={false} onSelect={noop} />,
    )

    const resolution = screen.getByText('352-1088p')
    const duration = screen.getByText('4-15s')
    const audio = screen.getByLabelText('Audio')

    expect(resolution.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(duration.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(audio.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(audio.getAttribute('aria-label')).toBe('Audio')
    expect(screen.queryByText(LONG_DESCRIPTION)).toBeNull()
    expect(screen.queryByText(/refs/)).toBeNull()
  })

  it('keeps the API video row badges without a description', () => {
    const preset = getPreset('wan-3.0')

    render(
      <ModelVideoRow
        model={{
          ...videoPickerModel(preset, null),
          description: LONG_DESCRIPTION,
        }}
        preset={preset}
        entry={null}
        selected={false}
        onSelect={noop}
      />,
    )

    expect(screen.getByText('480p-1080p')).toBeTruthy()
    expect(screen.getByText('5-30s')).toBeTruthy()
    expect(screen.getByLabelText('Audio')).toBeTruthy()
    expect(screen.queryByText(LONG_DESCRIPTION)).toBeNull()
  })
})
