// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { type UpaiModel, UpaiModelListSchema } from '@/core/protocol/upai'
import { type CustomEndpoint, CustomEndpointSchema } from '@/core/schemas/custom-endpoint'
import { ModelCustomRow } from '@/features/generator/model/ModelCustomRow'
import { pickerGroups, type PickerRow } from '@/features/generator/model/picker-groups'

import fixture from './fixtures/custom/comfy-images-models.json'

afterEach(cleanup)

/**
 * Real catalog from a ComfyUI instance on 2026-12-14, secrets stripped.
 * Every local model reports per_run_usd 0.0.
 */
const MODELS = UpaiModelListSchema.parse(fixture).data

const ENDPOINT = CustomEndpointSchema.parse({
  id: 'ep-local',
  label: 'ComfyUI',
  badge: 'NVDA',
  baseUrl: 'http://127.0.0.1:8188',
})

function noop(): void {}

interface RowsParams {
  endpoint: CustomEndpoint
  models: readonly UpaiModel[]
}

async function customRowsOf(params: RowsParams): Promise<PickerRow[]> {
  const { catalogFromModels } = await import('@/server/catalog/model-catalog-custom-entries')

  const catalog = catalogFromModels({
    endpoint: params.endpoint,
    image: params.models,
    video: [],
    isUnreachable: false,
  })

  const groups = pickerGroups({ models: [], entries: catalog.entries, kind: 'image' })

  return (
    groups.find((group) => {
      return group.kind === 'custom'
    })?.rows ?? []
  )
}

describe('ComfyUI row price', () => {
  it('keeps the real local catalog rows empty instead of Price unknown', async () => {
    const rows = await customRowsOf({ endpoint: ENDPOINT, models: MODELS })

    expect(rows.length).toBeGreaterThan(0)

    expect(
      rows.every((row) => {
        return row.priceText === ''
      }),
    ).toBe(true)

    const row = rows[0]

    if (row === undefined) {
      return
    }

    render(<ModelCustomRow model={row} entry={null} selected={false} onSelect={noop} />)

    expect(screen.queryByText('Price unknown')).toBeNull()
    expect(document.querySelector('[data-price-slot]')?.textContent).toBe('')
  })

  it('shows the model per-run price when the endpoint sets one', async () => {
    const priced = MODELS.map((model, index) => {
      if (index !== 0) {
        return model
      }

      return { ...model, pricing: { ...model.pricing, per_run_usd: 0.02 } }
    })

    const rows = await customRowsOf({ endpoint: ENDPOINT, models: priced })

    const shown = rows.filter((row) => {
      return row.priceText !== ''
    })

    expect(shown).toHaveLength(1)
    expect(shown[0]?.priceText).toBe('$0.02 / run')
  })

  it('shows the endpoint run price over a zero model price', async () => {
    const endpoint = { ...ENDPOINT, pricing: { mode: 'perRun' as const, usd: 0.05 } }
    const rows = await customRowsOf({ endpoint, models: MODELS })

    expect(
      rows.every((row) => {
        return row.priceText === '$0.05 / run'
      }),
    ).toBe(true)
  })

  it('keeps a free endpoint row empty', async () => {
    const endpoint = { ...ENDPOINT, pricing: { mode: 'free' as const, usd: 0 } }
    const rows = await customRowsOf({ endpoint, models: MODELS })

    expect(
      rows.every((row) => {
        return row.priceText === ''
      }),
    ).toBe(true)
  })
})
