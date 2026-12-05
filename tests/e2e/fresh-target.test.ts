import { describe, expect, it } from 'vitest'

import { isAppOrigin, sessionCookieParams } from './lib/origin.mjs'

describe('session cookie origin', () => {
  it('scopes the cookie to the app origin url instead of a domain', () => {
    const params = sessionCookieParams('token-value', 'http://127.0.0.1:4321')

    expect(params.url).toBe('http://127.0.0.1:4321')
    expect(params).not.toHaveProperty('domain')
    expect(params.name).toBe('upai_session')
    expect(params.value).toBe('token-value')
  })

  it('reads storage only on the app origin', () => {
    expect(isAppOrigin('http://127.0.0.1:4321', 'http://127.0.0.1:4321')).toBe(true)
    expect(isAppOrigin('null', 'http://127.0.0.1:4321')).toBe(false)
    expect(isAppOrigin('http://localhost:4321', 'http://127.0.0.1:4321')).toBe(false)
    expect(isAppOrigin('', 'http://127.0.0.1:4321')).toBe(false)
    expect(isAppOrigin(undefined, undefined)).toBe(false)
  })
})
