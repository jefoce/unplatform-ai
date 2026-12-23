import { describe, expect, it } from 'vitest'

import {
  mergeTimings,
  parseTimings,
  planShards,
  selectPartEntries,
  timingsByFile,
} from './e2e/lib/shards.mjs'

interface Entry {
  file: string
  name: string
}

interface Shard {
  entries: Entry[]
}

function entry(file: string, name: string): Entry {
  return { file, name }
}

function namesOf(entries: Entry[]): string[] {
  return entries.map((item) => {
    return item.name
  })
}

function shardNames(shards: Shard[]): string[][] {
  return shards.map((shard) => {
    return shard.entries.map((item) => {
      return item.name
    })
  })
}

describe('planShards', () => {
  it('goes round-robin in file order without timings', () => {
    const entries = [
      entry('a.mjs', 'a/one'),
      entry('a.mjs', 'a/two'),
      entry('b.mjs', 'b/one'),
      entry('c.mjs', 'c/one'),
    ]

    const shards = planShards({ entries, shardCount: 2, durations: new Map() })

    expect(shardNames(shards)).toEqual([['a/one', 'a/two', 'c/one'], ['b/one']])
  })

  it('gives the slowest files to the least loaded shard', () => {
    const entries = [entry('a.mjs', 'a/one'), entry('b.mjs', 'b/one'), entry('c.mjs', 'c/one')]

    const durations = new Map([
      ['a.mjs', 900],
      ['b.mjs', 800],
      ['c.mjs', 100],
    ])

    const shards = planShards({ entries, shardCount: 2, durations })

    expect(shardNames(shards)).toEqual([['a/one'], ['b/one', 'c/one']])
  })

  it('keeps every case of one file in the same shard', () => {
    const entries = [entry('a.mjs', 'a/one'), entry('b.mjs', 'b/one'), entry('a.mjs', 'a/two')]

    const names = shardNames(planShards({ entries, shardCount: 3, durations: new Map() }))

    const withA = names.filter((list) => {
      return list.includes('a/one')
    })

    expect(withA).toEqual([['a/one', 'a/two']])
  })
})

describe('selectPartEntries', () => {
  it('balances whole files across parts by duration', () => {
    const entries = [entry('a.mjs', 'a/one'), entry('b.mjs', 'b/one'), entry('c.mjs', 'c/one')]

    const durations = new Map([
      ['a.mjs', 900],
      ['b.mjs', 800],
      ['c.mjs', 100],
    ])

    const first = selectPartEntries({
      entries,
      partIndex: 0,
      partCount: 2,
      durations,
    })

    const second = selectPartEntries({
      entries,
      partIndex: 1,
      partCount: 2,
      durations,
    })

    expect(namesOf(first)).toEqual(['a/one'])
    expect(namesOf(second)).toEqual(['b/one', 'c/one'])
  })

  it('keeps every case of one file in the same part', () => {
    const entries = [entry('a.mjs', 'a/one'), entry('b.mjs', 'b/one'), entry('a.mjs', 'a/two')]

    const withA = []

    for (const partIndex of [0, 1, 2]) {
      const selected = selectPartEntries({
        entries,
        partIndex,
        partCount: 3,
        durations: new Map(),
      })

      const hasA = namesOf(selected).includes('a/one')

      if (hasA) {
        withA.push(partIndex)
      }
    }

    expect(withA).toHaveLength(1)
  })
})

describe('timings', () => {
  it('sums the last duration per file for one width', () => {
    const rows = [
      { file: 'a.mjs', case: 'a/one', width: 1440, ms: 10 },
      { file: 'a.mjs', case: 'a/two', width: 1440, ms: 15 },
      { file: 'a.mjs', case: 'a/one', width: 2560, ms: 99 },
    ]

    expect(timingsByFile(rows, 1440).get('a.mjs')).toBe(25)
  })

  it('keeps the newer duration of a case', () => {
    const previous = [{ file: 'a.mjs', case: 'a/one', width: 1440, ms: 10 }]
    const rows = [{ file: 'a.mjs', case: 'a/one', width: 1440, ms: 20 }]

    expect(mergeTimings(previous, rows)).toEqual([
      { file: 'a.mjs', case: 'a/one', width: 1440, ms: 20 },
    ])
  })

  it('keeps the retry count on a timing row', () => {
    const rows = [{ file: 'a.mjs', case: 'a/one', width: 1440, ms: 20, retries: 1 }]

    expect(parseTimings(rows)[0]).toEqual(rows[0])
    expect(mergeTimings([], rows)).toEqual(rows)
  })

  it('drops rows with the wrong shape', () => {
    const rows = [{ file: 'a.mjs', case: 'a/one', width: 1440, ms: 10 }, { ms: 'x' }]

    expect(parseTimings(rows)).toEqual([{ file: 'a.mjs', case: 'a/one', width: 1440, ms: 10 }])
    expect(parseTimings({})).toEqual([])
  })

  it('normalizes Windows paths in parsed timing rows', () => {
    const rows = [{ file: 'tests\\e2e\\cases\\a.mjs', case: 'a/one', width: 1440, ms: 10 }]

    expect(parseTimings(rows)[0].file).toBe('tests/e2e/cases/a.mjs')
  })

  it('merges Windows and POSIX timing rows for one case', () => {
    const previous = [{ file: 'tests/e2e/cases/a.mjs', case: 'a/one', width: 1440, ms: 10 }]
    const rows = [{ file: 'tests\\e2e\\cases\\a.mjs', case: 'a/one', width: 1440, ms: 20 }]

    expect(mergeTimings(previous, rows)).toHaveLength(1)
  })
})
