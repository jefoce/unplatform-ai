import { describe, expect, it, vi } from 'vitest'

import { fetchRetry } from './lib/fetch-retry.mjs'

const URL = 'http://127.0.0.1:4010/api/images?ids=a3c0b3a2-ee38-416d-957e-12c73dc97a25'

function fetchFailure(code: string, message: string): TypeError {
  const cause = Object.assign(new Error(message), { code })

  return new TypeError('fetch failed', { cause })
}

const okResponse = new Response('{"items":[]}')

describe('fetchRetry', () => {
  it('retries an idempotent GET once after a reset and returns the next response', async () => {
    const fetchFn = vi.fn().mockRejectedValueOnce(fetchFailure('ECONNRESET', 'socket hang up'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    fetchFn.mockResolvedValueOnce(okResponse)

    const response = await fetchRetry({ url: URL, fetchFn })

    expect(response).toBe(okResponse)
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledTimes(1)

    warn.mockRestore()
  })

  it('retries a GET once after an undici socket close', async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(fetchFailure('UND_ERR_SOCKET', 'other side closed'))

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    fetchFn.mockResolvedValueOnce(okResponse)

    const response = await fetchRetry({ url: URL, fetchFn })

    expect(response).toBe(okResponse)
    expect(fetchFn).toHaveBeenCalledTimes(2)

    warn.mockRestore()
  })

  it('never retries a POST', async () => {
    const error = fetchFailure('ECONNRESET', 'socket hang up')
    const fetchFn = vi.fn().mockRejectedValue(error)

    await expect(fetchRetry({ url: URL, init: { method: 'POST' }, fetchFn })).rejects.toBe(error)

    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('never retries a DELETE', async () => {
    const error = fetchFailure('ECONNRESET', 'socket hang up')
    const fetchFn = vi.fn().mockRejectedValue(error)

    await expect(fetchRetry({ url: URL, init: { method: 'DELETE' }, fetchFn })).rejects.toBe(error)

    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
})
