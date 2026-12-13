// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ModelImagePrice } from '@/features/generator/model/ModelImagePrice'

import type { CatalogEntry } from '../src/core/catalog'

const MISSING_ENTRY: CatalogEntry = {
  modelId: 'bytedance-seed/seedream-5-0-flash',
  presetId: 'seedream-5-0-flash',
  provider: null,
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

afterEach(cleanup)

describe('ModelImagePrice', () => {
  it('says Price unknown for a missing model instead of a number', () => {
    render(
      <ModelImagePrice id="seedream-5-0-flash" entry={MISSING_ENTRY} fallbackText="from $0.018" />,
    )

    expect(screen.getByText('Price unknown')).toBeTruthy()
    expect(screen.queryByText(/\$/)).toBeNull()
  })
})
