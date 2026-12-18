// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CatalogEntry } from '@/core/catalog'
import { getPreset } from '@/core/presets'
import { ModelVideoRow } from '@/features/generator/model/ModelVideoRow'
import { videoPickerModel } from '@/features/generator/model/video-picker-model'

afterEach(cleanup)

const PRESET = getPreset('wan-3.0')

function blockedEntry(): CatalogEntry {
  return {
    modelId: 'alibaba/wan-3.0',
    presetId: 'wan-3.0',
    provider: 'openrouter',
    status: 'missing',
    reason: 'Not available on OpenRouter right now.',
    pricing: null,
    source: {
      kind: 'openrouter',
      instanceId: 'openrouter',
      badge: null,
      workflowName: null,
      local: false,
    },
  }
}

function renderRow(isSelected: boolean, entry: CatalogEntry | null = null) {
  return render(
    <ModelVideoRow
      model={videoPickerModel(PRESET, entry)}
      preset={PRESET}
      entry={entry}
      selected={isSelected}
      onSelect={vi.fn()}
    />,
  )
}

describe('ModelVideoRow accessibility', () => {
  it('reports the selection state with aria-pressed', () => {
    const { rerender } = renderRow(false)
    const row = screen.getByRole('button')

    expect(row.getAttribute('aria-pressed')).toBe('false')

    rerender(
      <ModelVideoRow
        model={videoPickerModel(PRESET, null)}
        preset={PRESET}
        entry={null}
        selected
        onSelect={vi.fn()}
      />,
    )

    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true')
  })

  it('points aria-describedby at the blocked reason text', () => {
    renderRow(false, blockedEntry())

    const row = screen.getByRole('button')
    const describedBy = row.getAttribute('aria-describedby')

    expect(describedBy).toBeTruthy()

    if (describedBy === null) {
      throw new Error('Missing aria-describedby on blocked row')
    }

    expect(document.getElementById(describedBy)?.textContent).toBe(
      'Not available on OpenRouter right now.',
    )
  })

  it('leaves aria-describedby off an unblocked row', () => {
    renderRow(false)

    expect(screen.getByRole('button').getAttribute('aria-describedby')).toBeNull()
  })
})
