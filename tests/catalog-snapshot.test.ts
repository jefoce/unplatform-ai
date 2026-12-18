import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { isEmpty } from 'lodash-es'
import { afterAll, describe, expect, it } from 'vitest'

import {
  endpointFileName,
  endpointPricingSkus,
  findLatestSnapshotDir,
  loadCatalogSnapshot,
  loadImageEndpoints,
  numericPricingSkus,
} from './helpers/catalog-snapshot'
import { required } from './helpers/required'

const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'catalog-snapshot-'))

for (const name of ['live-2026-01-01', 'live-2026-12-18', 'live-bad-date', 'other']) {
  mkdirSync(path.join(tempRoot, name), { recursive: true })
}

afterAll(() => {
  rmSync(tempRoot, { recursive: true, force: true })
})

describe('catalog snapshot helper', () => {
  it('selects the newest live dated folder', () => {
    expect(path.basename(findLatestSnapshotDir(tempRoot))).toBe('live-2026-12-18')
  })

  it('maps model ids to endpoint file names', () => {
    expect(endpointFileName('provider/model-name')).toBe('provider_model-name-endpoints.json')
  })

  it('returns null for a missing endpoint file', () => {
    expect(loadImageEndpoints(tempRoot, 'missing/model')).toBeNull()
  })

  it('loads the newest snapshot and image endpoint pricing lines', () => {
    const snapshot = loadCatalogSnapshot()
    const model = required(snapshot.images[0], 'image model')
    const endpoints = required(loadImageEndpoints(snapshot.dir, model.id), 'image endpoints')
    const skus = endpointPricingSkus(endpoints)

    expect(path.basename(snapshot.dir)).toMatch(/^live-\d{4}-\d{2}-\d{2}$/u)
    expect(snapshot.videos.length).toBeGreaterThan(0)
    expect(snapshot.images.length).toBeGreaterThan(0)
    expect(endpoints.endpoints.length).toBeGreaterThan(0)
    expect(isEmpty(skus)).toBe(false)

    expect(
      Object.values(skus).every((value) => {
        return Number.isFinite(value)
      }),
    ).toBe(true)
  })

  it('parses video pricing skus as numbers', () => {
    const snapshot = loadCatalogSnapshot()

    const model = required(
      snapshot.videos.find((item) => {
        return !isEmpty(item.pricing_skus ?? {})
      }),
      'priced video model',
    )

    const skus = numericPricingSkus(model)

    expect(isEmpty(skus)).toBe(false)

    expect(
      Object.values(skus).every((value) => {
        return Number.isFinite(value)
      }),
    ).toBe(true)
  })
})
