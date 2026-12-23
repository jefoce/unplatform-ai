// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GPT_IMAGE_26_FLARE } from '@/core/presets/image/openai/gpt-image-2.6-flare'
import { SettingsRow } from '@/features/generator/panel/SettingsRow'
import { useGeneratorStore } from '@/features/generator/store/store'
import { ImageOptionsRow } from '@/features/image-generator/options/ImageOptionsRow'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import type * as QualityOptionPopoverModule from '@/features/shared/QualityOptionPopover'
import { QualityOptionPopover } from '@/features/shared/QualityOptionPopover'

import { Observer } from './helpers/history'
import { PANEL_QUALITY_CHIP_CLASS, QUALITY_CHIP_CLASS } from './helpers/quality-chip'
import { required } from './helpers/required'

vi.mock('@/lib/api/catalog', () => {
  return {
    useModelEntry: () => {
      return null
    },
  }
})

vi.mock('@/features/shared/QualityOptionPopover', async (importOriginal) => {
  const actual = await importOriginal<typeof QualityOptionPopoverModule>()

  return { ...actual, QualityOptionPopover: vi.fn(actual.QualityOptionPopover) }
})

const qualitySpy = vi.mocked(QualityOptionPopover)

function qualityChipOf(trigger: HTMLElement) {
  return {
    tag: trigger.tagName,
    className: trigger.className,
    ariaLabel: trigger.getAttribute('aria-label'),
    text: trigger.textContent,
    html: trigger.innerHTML,
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  qualitySpy.mockClear()

  useGeneratorStore.setState({
    presetId: 'flux-3-1-video',
    quality: 'high',
    duration: 5,
    aspectRatio: '16:9',
    resolution: '1080p',
  })

  useImageGeneratorStore.setState({
    aspectRatio: '1:1',
    resolution: '1K',
    quality: 'high',
    background: 'auto',
  })
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('QualityOptionPopover', () => {
  it('renders the shared Sparkles chip and reports the picked quality', async () => {
    const handleValueChange = vi.fn()

    render(
      <QualityOptionPopover
        options={['low', 'high']}
        labels={{ low: 'Low', high: 'High' }}
        value="high"
        onValueChange={handleValueChange}
      />,
    )

    const trigger = required(screen.getByRole('button', { name: 'Quality: High' }), 'quality chip')
    const icon = required(trigger.querySelector('svg.lucide-sparkles'), 'sparkles icon')

    expect(trigger.textContent).toBe('High')
    expect(trigger.className).toBe(QUALITY_CHIP_CLASS)
    expect(trigger.getAttribute('aria-label')).toBe('Quality: High')
    expect(trigger.firstElementChild?.className).toContain('size-4')
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    expect(icon.getAttribute('stroke')).toBe('currentColor')
    expect(icon.getAttribute('width')).toBe('14')
    expect(icon.getAttribute('height')).toBe('14')

    fireEvent.click(trigger)

    const group = await screen.findByRole('radiogroup', { name: 'Quality' })

    expect(
      within(group)
        .getAllByRole('radio')
        .map((row) => {
          return row.textContent
        }),
    ).toEqual(['Low', 'High'])

    fireEvent.click(within(group).getByRole('radio', { name: 'Low' }))

    expect(handleValueChange).toHaveBeenCalledWith('low')
  })

  it('is used by both the video settings row and the image options row', () => {
    render(<SettingsRow />)

    expect(qualitySpy).toHaveBeenCalled()

    expect(qualitySpy.mock.calls.at(-1)?.[0]).toMatchObject({
      options: ['low', 'high'],
      labels: { low: 'Low', high: 'High' },
      value: 'high',
    })

    cleanup()
    qualitySpy.mockClear()

    render(<ImageOptionsRow preset={GPT_IMAGE_26_FLARE} />)

    expect(qualitySpy).toHaveBeenCalled()

    expect(qualitySpy.mock.calls.at(-1)?.[0]).toMatchObject({
      options: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
      labels: {
        auto: 'Auto',
        low: 'Low',
        medium: 'Medium',
        high: 'High',
        xhigh: 'Extra High',
        max: 'Max',
      },
      value: 'high',
    })
  })

  it('uses the panel trigger in the video settings row and the bar chip in the image row', () => {
    render(<SettingsRow />)

    const videoTrigger = required(
      screen.getByRole('button', { name: 'Quality: High' }),
      'video quality chip',
    )

    const videoChip = qualityChipOf(videoTrigger)

    cleanup()
    render(<ImageOptionsRow preset={GPT_IMAGE_26_FLARE} />)

    const imageTrigger = required(
      screen.getByRole('button', { name: 'Quality: High' }),
      'image quality chip',
    )

    const imageChip = qualityChipOf(imageTrigger)

    expect(videoChip.className).toBe(PANEL_QUALITY_CHIP_CLASS)
    expect(imageChip.className).toBe(QUALITY_CHIP_CLASS)
    expect(imageChip).not.toEqual(videoChip)
    expect(videoChip.text).toBe('High')
    expect(imageChip.text).toBe('High')
  })
})
