// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { iconFor } from '@/features/generator/model/icon-for'
import { type PickerRow, toolRow } from '@/features/generator/model/picker-groups'

function openRouterRow(): PickerRow {
  return {
    id: 'gemini-omni-1.2-flash',
    title: 'Gemini Omni 1.2 Flash',
    icon: 'sparkles',
    description: '',
    priceText: '',
    kind: 'openrouter',
    badge: null,
    status: 'available',
    reason: null,
    isCustom: false,
    resolutionText: null,
    durationText: null,
    hasAudio: false,
    mediaKind: 'video',
  }
}

function localRow(): PickerRow {
  return {
    id: 'custom.nvda.wan22-i2v',
    title: 'Wan 2.2 I2V (local)',
    icon: 'sparkles',
    description: '',
    priceText: '',
    kind: 'custom',
    badge: 'NVDA',
    status: 'available',
    reason: null,
    isCustom: true,
    resolutionText: null,
    durationText: null,
    hasAudio: false,
    mediaKind: 'video',
  }
}

afterEach(() => {
  cleanup()
})

describe('iconFor', () => {
  it('shows the brand for an OpenRouter model', () => {
    const { container } = render(<>{iconFor(openRouterRow())}</>)

    expect(container.querySelector('[data-brand="google"]')).not.toBeNull()
  })

  it('shows the tool lucide icon for a tool', () => {
    const { container } = render(<>{iconFor(toolRow('upscale', 'video'))}</>)

    expect(container.querySelector('svg.lucide-sparkles')).not.toBeNull()
    expect(container.querySelector('[data-brand]')).toBeNull()
  })

  it('shows nothing for a local model', () => {
    const { container } = render(<>{iconFor(localRow())}</>)

    expect(container.innerHTML).toBe('')
  })
})
