// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CATALOG_STALE_REASON } from '@/core/catalog'
import { PROVIDER_FAILING_WINDOW_MS } from '@/core/constants'
import { getPreset } from '@/core/presets'
import { ModelPickerTrigger } from '@/features/generator/model/ModelPickerTrigger'
import { ModelVideoRow } from '@/features/generator/model/ModelVideoRow'
import type { PickerRow } from '@/features/generator/model/picker-groups'
import {
  recordModelSubmitFailure,
  resetProviderFailingStore,
  useProviderFailingReason,
} from '@/features/generator/model/provider-failing-store'
import { videoPickerModel } from '@/features/generator/model/video-picker-model'
import { Popover } from '@/ui/Popover'

const WARNING = 'Failing at the provider right now'
const REASON = 'Google rejected the request (project storage is off)'
const PRESET = getPreset('gemini-omni-1.2-flash')

const MODEL_ROW: PickerRow = {
  id: PRESET.id,
  title: PRESET.title,
  icon: PRESET.icon,
  description: '',
  priceText: '',
  resolutionText: '360p-4K',
  durationText: '3-15s',
  hasAudio: true,
  mediaKind: 'video',
  status: 'available',
  reason: null,
}

const STALE_CUSTOM_ROW: PickerRow = {
  id: 'custom.cu1.video',
  title: 'Custom Video',
  icon: 'sparkles',
  description: '',
  priceText: '$0.02 / run',
  resolutionText: '352-1088p',
  durationText: '4-15s',
  hasAudio: true,
  mediaKind: 'video',
  kind: 'custom',
  badge: 'CU1',
  status: 'available',
  reason: 'Catalog is stale',
  isCustom: true,
}

function failTwice(modelId: string, reason = REASON): void {
  recordModelSubmitFailure({ modelId, kind: 'provider', reason })
  recordModelSubmitFailure({ modelId, kind: 'provider', reason })
}

function warningOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('[data-provider-failing]')
}

beforeEach(() => {
  resetProviderFailingStore()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('ModelVideoRow provider warning', () => {
  it('shows the warning and keeps the row selectable', async () => {
    failTwice(PRESET.id)
    const onSelect = vi.fn()

    const { container } = render(
      <ModelVideoRow
        model={videoPickerModel(PRESET, null)}
        preset={PRESET}
        entry={null}
        selected={false}
        onSelect={onSelect}
      />,
    )

    const row = screen.getByRole('button')
    const warning = screen.getByText(WARNING)

    expect(row.hasAttribute('disabled')).toBe(false)
    expect(warningOf(container)).not.toBeNull()

    fireEvent.focus(warning)
    expect((await screen.findByRole('tooltip')).textContent).toBe(REASON)

    fireEvent.click(row)
    expect(onSelect).toHaveBeenCalledWith(PRESET.id)
  })

  it('shows the reason on pointer hover', async () => {
    failTwice(PRESET.id)

    const { container } = render(
      <ModelVideoRow
        model={videoPickerModel(PRESET, null)}
        preset={PRESET}
        entry={null}
        selected={false}
        onSelect={vi.fn()}
      />,
    )

    const warning = warningOf(container)

    expect(warning).not.toBeNull()

    if (warning === null) {
      throw new Error('Missing provider warning')
    }

    fireEvent.pointerMove(warning, { pointerId: 1, clientX: 12, clientY: 12 })
    expect((await screen.findByRole('tooltip')).textContent).toBe(REASON)
  })

  it('hides the warning until two provider failures', () => {
    recordModelSubmitFailure({ modelId: PRESET.id, kind: 'provider', reason: REASON })

    render(
      <ModelVideoRow
        model={videoPickerModel(PRESET, null)}
        preset={PRESET}
        entry={null}
        selected={false}
        onSelect={vi.fn()}
      />,
    )

    expect(screen.queryByText(WARNING)).toBeNull()
  })
})

describe('ModelPickerTrigger provider warning', () => {
  it.each(['panel', 'bar'] as const)('shows the warning in the %s card', async (variant) => {
    failTwice(PRESET.id)

    render(
      <Popover>
        <ModelPickerTrigger model={MODEL_ROW} title={PRESET.title} kind="video" variant={variant} />
      </Popover>,
    )

    const trigger = screen.getByText(PRESET.title).closest('button')
    const warning = screen.getByText(WARNING)

    expect(trigger).not.toBeNull()
    expect(trigger?.hasAttribute('disabled')).toBe(false)

    fireEvent.focus(warning)
    expect((await screen.findByRole('tooltip')).textContent).toBe(REASON)
  })

  it('keeps the stale card warning and tool error alongside it', () => {
    failTwice(STALE_CUSTOM_ROW.id)

    render(
      <Popover>
        <ModelPickerTrigger
          model={STALE_CUSTOM_ROW}
          title={STALE_CUSTOM_ROW.title}
          kind="video"
          toolError="Tool run failed"
        />
      </Popover>,
    )

    const card = screen.getByText(WARNING).closest('button')

    expect(card).not.toBeNull()

    if (card === null) {
      throw new Error('Missing model card')
    }

    expect(within(card).getByText(WARNING)).toBeTruthy()

    expect(
      card.querySelector(`[aria-label=${JSON.stringify(CATALOG_STALE_REASON)}]`),
    ).not.toBeNull()

    expect(card.hasAttribute('disabled')).toBe(false)
  })
})

describe('provider failing warning expiry', () => {
  it('clears the warning after an hour with no new submit', () => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.parse('2026-12-20T10:00:00.000Z'))

    failTwice(PRESET.id)

    const { result } = renderHook(() => {
      return useProviderFailingReason(PRESET.id)
    })

    expect(result.current).toBe(REASON)

    act(() => {
      vi.advanceTimersByTime(PROVIDER_FAILING_WINDOW_MS)
    })

    expect(result.current).toBeNull()
  })
})
