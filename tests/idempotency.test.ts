import { randomUUID } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { HttpError } from '@/server/errors'
import { idempotencyKeyOf, withIdempotency } from '@/server/services/idempotency'

describe('idempotencyKeyOf', () => {
  it('reads the header and trims the blank case', () => {
    const withKey = new Request('http://127.0.0.1/api', {
      headers: { 'Idempotency-Key': 'key-1' },
    })

    const withoutKey = new Request('http://127.0.0.1/api')

    expect(idempotencyKeyOf(withKey)).toBe('key-1')
    expect(idempotencyKeyOf(withoutKey)).toBeNull()
  })
})

describe('withIdempotency', () => {
  it('runs each distinct key once', async () => {
    const calls: string[] = []

    await withIdempotency({
      key: randomUUID(),
      run: async () => {
        calls.push('a')
      },
    })

    await withIdempotency({
      key: randomUUID(),
      run: async () => {
        calls.push('b')
      },
    })

    expect(calls).toEqual(['a', 'b'])
  })

  it('rejects a repeat key after the first create succeeds', async () => {
    const key = randomUUID()
    let runs = 0

    await withIdempotency({
      key,
      run: async () => {
        runs += 1
      },
    })

    await expect(
      withIdempotency({
        key,
        run: async () => {
          runs += 1
        },
      }),
    ).rejects.toBeInstanceOf(HttpError)

    expect(runs).toBe(1)
  })

  it('runs every time without a key', async () => {
    let runs = 0

    await withIdempotency({ key: null, run: async () => {} })
    await withIdempotency({ key: null, run: async () => {} })

    await withIdempotency({
      key: null,
      run: async () => {
        runs += 1
      },
    })

    expect(runs).toBe(1)
  })

  it('keeps the key free after a failed create', async () => {
    const key = randomUUID()
    let runs = 0

    await expect(
      withIdempotency({
        key,
        run: async () => {
          runs += 1

          throw new Error('create failed')
        },
      }),
    ).rejects.toThrow('create failed')

    await withIdempotency({
      key,
      run: async () => {
        runs += 1
      },
    })

    expect(runs).toBe(2)
  })
})

describe('withIdempotency while a create is running', () => {
  it('serializes a duplicate key and rejects it', async () => {
    const key = randomUUID()
    const blocked = Promise.withResolvers<void>()
    const started = Promise.withResolvers<void>()
    let runs = 0

    const first = withIdempotency({
      key,
      run: async () => {
        runs += 1
        started.resolve()
        await blocked.promise

        return 'first'
      },
    })

    const second = withIdempotency({
      key,
      run: async () => {
        runs += 1

        return 'second'
      },
    })

    await started.promise

    expect(runs).toBe(1)

    blocked.resolve()

    await expect(first).resolves.toBe('first')
    await expect(second).rejects.toMatchObject({ status: 409 })
    expect(runs).toBe(1)
  })
})

describe('paid submit responses', () => {
  it('marks a 2xx submit with an unparseable body as possibly billed', async () => {
    const { chargedUnknownError } = await import('@/server/providers/custom/errors')
    const { isUncertain } = await import('@/server/jobs/image-calls')
    const error = chargedUnknownError('Invalid submit response')

    expect(error.kind).toBe('charged_unknown')
    expect(isUncertain(error)).toBe(true)
  })
})
