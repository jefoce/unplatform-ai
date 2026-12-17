import { describe, expect, it } from 'vitest'

import { paginate, recordActivityAt, sortRecords } from '../src/core/feed/history-filters'
import { at, record } from './helpers/history-records'

function idsOf(records: { id: string }[]): string[] {
  return records.map((item) => {
    return item.id
  })
}

describe('recordActivityAt', () => {
  it('prefers the stored activity time over creation', () => {
    const item = record({ id: 'a', createdAt: at(1), activityAt: at(9) })

    expect(recordActivityAt(item)).toBe(at(9))
  })

  it('falls back to the newest version time, then creation', () => {
    const legacy = record({
      id: 'b',
      createdAt: at(2),
      edits: { count: 2, coverId: 'v2', lastVersionAt: at(8) },
    })

    const plain = record({ id: 'c', createdAt: at(3) })

    expect(recordActivityAt(legacy)).toBe(at(8))
    expect(recordActivityAt(plain)).toBe(at(3))
  })
})

describe('history order by activity', () => {
  it('sorts a just edited record above a newer creation', () => {
    const edited = record({ id: 'old', createdAt: at(1), activityAt: at(9) })
    const fresh = record({ id: 'new', createdAt: at(5) })

    expect(idsOf(sortRecords([fresh, edited]))).toEqual(['old', 'new'])
  })

  it('does not repeat a record that moves up between two pages', () => {
    const first = record({ id: 'a', createdAt: at(1), activityAt: at(10) })
    const second = record({ id: 'b', createdAt: at(2), activityAt: at(9) })
    const tail = record({ id: 'c', createdAt: at(3), activityAt: at(8) })

    const page = paginate({ records: sortRecords([first, second, tail]), cursor: null, limit: 2 })

    expect(page.nextCursor).toBe(`2|${at(9)}|b`)

    const moved = {
      ...second,
      activityAt: at(11),
    }

    const next = paginate({
      records: sortRecords([first, moved, tail]),
      cursor: page.nextCursor,
      limit: 2,
    })

    expect(idsOf(next.items)).toEqual(['c'])
    expect(next.isStale).toBe(false)
  })

  it('flags a cursor whose next record moved above it between pages', () => {
    const first = record({ id: 'a', createdAt: at(10) })
    const second = record({ id: 'b', createdAt: at(9) })
    const tail = record({ id: 'c', createdAt: at(8) })

    const page = paginate({ records: sortRecords([first, second, tail]), cursor: null, limit: 2 })

    // The tail is edited after page 1 was read and now sits above its cursor.
    const moved = { ...tail, activityAt: at(11) }

    const next = paginate({
      records: sortRecords([moved, first, second]),
      cursor: page.nextCursor,
      limit: 2,
    })

    expect(idsOf(next.items)).toEqual([])
    expect(next.isStale).toBe(true)
  })
})
