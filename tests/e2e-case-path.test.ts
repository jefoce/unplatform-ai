import { describe, expect, it } from 'vitest'

import { isKeychainRealFile, normalizeCasePath } from './e2e/lib/case-path.mjs'

describe('isKeychainRealFile', () => {
  it('accepts the keychain-real file with POSIX separators', () => {
    expect(isKeychainRealFile('tests/e2e/cases/keychain-real.mjs')).toBe(true)
  })

  it('accepts the keychain-real file with Windows separators', () => {
    expect(isKeychainRealFile('tests\\e2e\\cases\\keychain-real.mjs')).toBe(true)
  })

  it('rejects another case file', () => {
    expect(isKeychainRealFile('tests/e2e/cases/keychain.mjs')).toBe(false)
    expect(isKeychainRealFile('tests/e2e/cases/keychain-real.mjs.bak')).toBe(false)
  })
})

describe('normalizeCasePath', () => {
  it('turns Windows separators into forward slashes', () => {
    expect(normalizeCasePath('tests\\e2e\\cases\\feed.mjs')).toBe('tests/e2e/cases/feed.mjs')
  })
})
