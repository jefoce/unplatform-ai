import { describe, expect, it } from 'vitest'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { HistoryFilters } from '@/core/types'
import { sortedHistory } from '@/server/services/history-sort-cache'

import { record } from './helpers/history'

const filters: HistoryFilters = { status: 'all', tab: 'all', mode: 'all', audio: 'any' }

function at(id: string, createdAt: string): GenerationRecord {
  return { ...record(id), createdAt }
}

describe('sortedHistory', () => {
  it('reuses the same list until the write counter changes', () => {
    const records = [at('a', '2026-01-01T00:00:00.000Z'), at('b', '2026-01-02T00:00:00.000Z')]

    const first = sortedHistory({ records, revision: 1, filters })
    const second = sortedHistory({ records, revision: 1, filters })

    expect(second).toBe(first)

    expect(
      first.map((entry) => {
        return entry.id
      }),
    ).toEqual(['b', 'a'])
  })

  it('re-sorts after a write', () => {
    const before = [at('a', '2026-01-01T00:00:00.000Z'), at('b', '2026-01-02T00:00:00.000Z')]

    sortedHistory({ records: before, revision: 2, filters })

    const after = [at('a', '2026-03-01T00:00:00.000Z'), at('b', '2026-01-02T00:00:00.000Z')]
    const sorted = sortedHistory({ records: after, revision: 3, filters })

    expect(
      sorted.map((entry) => {
        return entry.id
      }),
    ).toEqual(['a', 'b'])
  })
})
