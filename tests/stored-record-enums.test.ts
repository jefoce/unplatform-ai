import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { isRecord } from '../src/core/guards'
import { GenerationRecordSchema } from '../src/core/schemas/generation-record'
import { UploadItemSchema } from '../src/core/schemas/upload-item'

const FIXTURES = path.join(process.cwd(), 'tests/fixtures')

async function loadJson(relative: string): Promise<unknown> {
  const text = await fs.readFile(path.join(FIXTURES, relative), 'utf8')

  return JSON.parse(text)
}

describe('generation record enum values', () => {
  it('keeps future generation enum values as unknown', async () => {
    const raw = await loadJson('records/pending.json')

    if (!isRecord(raw) || !isRecord(raw.input) || !isRecord(raw.cost)) {
      throw new Error('pending fixture must hold input and cost')
    }

    const parsed = GenerationRecordSchema.parse({
      ...raw,
      status: 'paused',
      provider: 'future-provider',
      input: { ...raw.input, tab: 'future-tab', quality: 'future-quality' },
      cost: { ...raw.cost, priceSource: 'future-price' },
      origin: { kind: 'tool', tool: 'future-tool', options: {} },
      tool: {
        role: 'future-role',
        engine: 'future-engine',
        label: 'Future tool',
        inputs: { scale: 2 },
      },
    })

    expect(parsed.status).toBe('unknown')
    expect(parsed.provider).toBe('unknown')
    expect(parsed.input.tab).toBe('unknown')
    expect(parsed.input.quality).toBe('unknown')
    expect(parsed.cost.priceSource).toBe('unknown')
    expect(parsed.origin?.tool).toBe('unknown')
    expect(parsed.tool?.role).toBe('unknown')
    expect(parsed.tool?.engine).toBe('unknown')
  })

  it('keeps future snapshot and submit enum values as unknown', async () => {
    const raw = await loadJson('records/pending.json')

    if (!isRecord(raw) || !isRecord(raw.inputsSnapshot)) {
      throw new Error('pending fixture must hold an input snapshot')
    }

    const [firstId] = Object.keys(raw.inputsSnapshot)

    if (isNil(firstId)) {
      throw new Error('pending fixture must hold a snapshot item')
    }

    const firstItem = raw.inputsSnapshot[firstId]

    if (!isRecord(firstItem)) {
      throw new Error('pending fixture snapshot item must be an object')
    }

    const parsed = GenerationRecordSchema.parse({
      ...raw,
      inputsSnapshot: {
        [firstId]: {
          ...firstItem,
          kind: 'future-kind',
          source: 'future-source',
          transport: 'future-transport',
          format: 'future-format',
          flattened: 'future-color',
        },
      },
      submit: { stage: 'future-stage' },
      progress: { percent: 10, queuePosition: null, waitingOn: 'future-wait' },
    })

    expect(parsed.inputsSnapshot?.[firstId]).toMatchObject({
      kind: 'unknown',
      source: 'unknown',
      transport: 'unknown',
      format: 'unknown',
      flattened: 'unknown',
    })

    expect(parsed.submit?.stage).toBe('unknown')
    expect(parsed.progress?.waitingOn).toBe('unknown')
  })
})

describe('upload item enum values', () => {
  it('keeps future upload enum values as unknown', async () => {
    const raw = await loadJson('uploads/item.json')

    if (!isRecord(raw)) {
      throw new Error('upload fixture must be an object')
    }

    const parsed = UploadItemSchema.parse({
      ...raw,
      kind: 'future-kind',
      source: 'future-source',
      linkMode: 'future-link-mode',
    })

    expect(parsed.kind).toBe('unknown')
    expect(parsed.source).toBe('unknown')
    expect(parsed.linkMode).toBe('unknown')
  })
})
