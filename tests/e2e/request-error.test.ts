import { describe, expect, it } from 'vitest'

import { requestError } from './lib/request-error.mjs'

const URL = 'http://127.0.0.1:4010/api/media/output.png'

function fetchFailure(code: string, message: string): Error {
  const cause = Object.assign(new Error(message), { code })

  return new TypeError('fetch failed', { cause })
}

describe('requestError', () => {
  it('names the method, the URL and the socket error', () => {
    const error = requestError({
      method: 'GET',
      url: URL,
      error: fetchFailure('ECONNRESET', 'socket hang up'),
    })

    expect(error.message).toBe(`GET ${URL} failed: fetch failed: socket hang up (ECONNRESET)`)
  })

  it('keeps the code when the cause message already spells it', () => {
    const error = requestError({
      method: 'GET',
      url: URL,
      error: fetchFailure('ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:4010'),
    })

    expect(error.message).toBe(
      `GET ${URL} failed: fetch failed: connect ECONNREFUSED 127.0.0.1:4010`,
    )
  })

  it('names an undici socket failure', () => {
    const error = requestError({
      method: 'POST',
      url: URL,
      error: fetchFailure('UND_ERR_SOCKET', 'other side closed'),
    })

    expect(error.message).toContain('UND_ERR_SOCKET')
  })

  it('keeps the original fetch error as the cause', () => {
    const original = fetchFailure('ECONNRESET', 'socket hang up')
    const error = requestError({ method: 'GET', url: URL, error: original })

    expect(error.cause).toBe(original)
  })
})
