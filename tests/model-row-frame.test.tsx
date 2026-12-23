// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { noop } from 'lodash-es'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PickerModel } from '@/core/feed/picker-model'
import { getPreset } from '@/core/presets'
import { MODEL_ROW_CLASSES } from '@/features/generator/model/model-row-classes'
import { ModelCustomRow } from '@/features/generator/model/ModelCustomRow'
import { ModelGenericRow } from '@/features/generator/model/ModelGenericRow'
import { ModelToolRow } from '@/features/generator/model/ModelToolRow'
import { ModelVideoRow } from '@/features/generator/model/ModelVideoRow'
import { type PickerRow, toolRow } from '@/features/generator/model/picker-groups'
import { videoPickerModel } from '@/features/generator/model/video-picker-model'

afterEach(cleanup)

const GENERIC_MODEL: PickerModel = {
  id: 'image-model',
  title: 'Image Model',
  icon: 'sparkles',
  description: 'A description',
  priceText: 'from $0.01',
}

const CUSTOM_MODEL: PickerRow = {
  id: 'custom.cu1.video',
  title: 'Custom Video',
  icon: 'sparkles',
  description: '',
  priceText: '$0.02 / run',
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

const WAN = getPreset('wan-3.0')

function expectFrame() {
  const row = screen.getByRole('button')

  expect(row.tagName).toBe('BUTTON')
  expect(row.className).toContain(MODEL_ROW_CLASSES)
  expect(row.querySelector('[data-model-icon]')).not.toBeNull()
  expect(row.querySelector('[data-model-check]')).not.toBeNull()
  expect(row.getAttribute('aria-pressed')).toBe('false')

  return row
}

describe('shared model row frame', () => {
  it('keeps the generic baseline header and image price slot', () => {
    render(<ModelGenericRow model={GENERIC_MODEL} entry={null} selected={false} onSelect={noop} />)

    const row = expectFrame()
    const header = row.querySelector('[data-model-title]')?.parentElement

    expect(header?.className).toContain('items-baseline')
    expect(row.querySelector('[data-price-slot]')?.textContent).toBe('from $0.01')
    expect(row.hasAttribute('data-tool-picker-row')).toBe(false)
  })

  it('keeps the video centered header, reason id and capability badges', () => {
    const entry = {
      modelId: 'alibaba/wan-3.0',
      presetId: 'wan-3.0',
      provider: 'openrouter' as const,
      status: 'missing' as const,
      reason: 'Not available on OpenRouter right now.',
      pricing: null,
      source: {
        kind: 'openrouter' as const,
        instanceId: 'openrouter',
        badge: null,
        workflowName: null,
        local: false,
      },
    }

    render(
      <ModelVideoRow
        model={videoPickerModel(WAN, entry)}
        preset={WAN}
        entry={entry}
        selected={false}
        onSelect={noop}
      />,
    )

    const row = expectFrame()

    expect(row.querySelector('[data-model-title]')?.parentElement?.className).toContain(
      'items-center',
    )

    expect(screen.getByText('480p-1080p')).toBeTruthy()
    expect(screen.getByText('5-30s')).toBeTruthy()
    expect(screen.getByLabelText('Audio')).toBeTruthy()

    const describedBy = row.getAttribute('aria-describedby')

    expect(describedBy).toBeTruthy()

    expect(document.getElementById(describedBy ?? '')?.textContent).toBe(
      'Not available on OpenRouter right now.',
    )
  })

  it('keeps the custom icon badge, warning extra and price text', () => {
    render(<ModelCustomRow model={CUSTOM_MODEL} entry={null} selected={false} onSelect={noop} />)

    const row = expectFrame()

    expect(row.querySelector('[data-model-icon] [data-endpoint-badge]')?.textContent).toBe('CU1')
    expect(row.querySelector('[data-price-slot]')?.textContent).toBe('$0.02 / run')

    expect(row.querySelector('[data-model-title]')?.parentElement?.className).toContain(
      'items-center',
    )

    expect(screen.getByText('352-1088p')).toBeTruthy()
    expect(screen.getByLabelText('Audio')).toBeTruthy()
  })

  it('keeps the tool row without a price or model title hook', () => {
    const model = toolRow('upscale', 'image')

    render(<ModelToolRow model={model} entry={null} selected={false} onSelect={vi.fn()} />)

    const row = expectFrame()

    expect(row.getAttribute('data-tool-picker-row')).toBe('upscale')
    expect(row.querySelector('[data-model-title]')).toBeNull()
    expect(row.querySelector('[data-price-slot]')).toBeNull()
    expect(screen.getByText(model.description)).toBeTruthy()
  })
})
