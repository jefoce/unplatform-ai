import { describe, expect, it } from 'vitest'

import { BASE_CHROME_FLAGS } from './e2e/lib/chrome-flags.mjs'
import { assertNoExtensionTargets, extensionTargets } from './e2e/lib/extension-targets.mjs'

interface Target {
  type: string
  url: string
}

describe('extensionTargets', () => {
  it('finds a chrome extension service worker', () => {
    const targets: Target[] = [
      { type: 'page', url: 'http://127.0.0.1:3000/' },
      { type: 'service_worker', url: 'chrome-extension://abcdef/background.js' },
    ]

    expect(extensionTargets(targets)).toEqual([targets[1]])
  })

  it('ignores the app page and blank targets', () => {
    expect(
      extensionTargets([
        { type: 'page', url: 'http://127.0.0.1:3000/' },
        { type: 'page', url: '' },
      ]),
    ).toEqual([])
  })
})

describe('Chrome launch flags', () => {
  it('disables component extensions with a background page', () => {
    expect(BASE_CHROME_FLAGS).toContain('--disable-component-extensions-with-background-pages')
  })
})

describe('assertNoExtensionTargets', () => {
  it('passes a browser with no extension target', () => {
    expect(() => {
      assertNoExtensionTargets([{ type: 'page', url: 'about:blank' }])
    }).not.toThrow()
  })

  it('fails with the target type and url', () => {
    expect(() => {
      assertNoExtensionTargets([
        { type: 'service_worker', url: 'chrome-extension://abcdef/background.js' },
      ])
    }).toThrow('service_worker:chrome-extension://abcdef/background.js')
  })
})
