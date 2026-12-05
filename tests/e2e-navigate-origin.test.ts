import { describe, expect, it } from 'vitest'

import { PageDriver } from './e2e/lib/cdp.mjs'
import { withFake } from './e2e/lib/fake-cdp'

describe('navigateForOrigin', () => {
  it('establishes the origin on frameNavigated while the document stays interactive', async () => {
    await withFake({}, async (fake, url) => {
      const driver = new PageDriver(fake)

      await expect(driver.navigateForOrigin(url, { loadCheckMs: 0 })).resolves.toBeUndefined()

      expect(fake.isPageEnabledAtNavigate).toBe(true)
      expect(fake.isNetworkEnabledAtNavigate).toBe(true)
      expect(fake.frameListenersAtNavigate).toBe(1)
    })
  }, 2_000)

  it('establishes the origin by polling when frameNavigated is missed', async () => {
    await withFake({ firesFrameNavigated: false }, async (fake, url) => {
      const driver = new PageDriver(fake)

      await expect(driver.navigateForOrigin(url, { loadCheckMs: 0 })).resolves.toBeUndefined()
    })
  }, 2_000)

  it('records the pending requests when the document never completes', async () => {
    await withFake({}, async (fake, url) => {
      const driver = new PageDriver(fake)

      await driver.navigateForOrigin(url, { loadCheckMs: 20 })

      await new Promise((resolve) => {
        setTimeout(resolve, 60)
      })

      const stalled = driver.stalledLoad

      expect(stalled?.readyState).toBe('interactive')
      expect(stalled?.pending[0]?.url).toBe(fake.requestUrl)
    })
  }, 2_000)

  it('ignores a frameNavigated from another session and uses the fallback', async () => {
    await withFake({ frameSessionId: 'other-session', pollOrigin: false }, async (fake, url) => {
      const driver = new PageDriver(fake, 'own-session')
      let didRecover = false

      await driver.navigateForOrigin(url, {
        loadCheckMs: 0,
        fallbackMs: 30,
        fallback: async () => {
          didRecover = true
          driver.navigationPath = 'test-fallback'
        },
      })

      expect(didRecover).toBe(true)
      expect(driver.navigationPath).toBe('test-fallback')
    })
  }, 2_000)

  it('fails fast with the Page.navigate errorText', async () => {
    await withFake(
      {
        firesFrameNavigated: false,
        pollOrigin: false,
        navigateResult: {
          frameId: 'frame-1',
          loaderId: 'loader-1',
          errorText: 'net::ERR_CONNECTION_REFUSED',
        },
      },
      async (fake, url) => {
        const driver = new PageDriver(fake)

        await expect(driver.navigateForOrigin(url, { loadCheckMs: 0 })).rejects.toThrow(
          'net::ERR_CONNECTION_REFUSED',
        )
      },
    )
  }, 2_000)
})

describe('navigateForOrigin navigation retry', () => {
  it('commits on /api/health before loading the app page', async () => {
    await withFake({}, async (fake, url) => {
      const driver = new PageDriver(fake)

      await driver.navigateForOrigin(url, { loadCheckMs: 0 })

      const healthUrl = `${new URL(url).origin}/api/health`

      expect(fake.navigateCalls).toEqual([healthUrl, url])
      expect(driver.navigations[0]?.url).toBe(healthUrl)
      expect(driver.navigations[1]?.url).toBe(url)
    })
  }, 2_000)

  it('recovers when the first navigation is aborted and a redirect commits', async () => {
    await withFake(
      {
        navigates: [{ errorText: 'net::ERR_ABORTED', frameUrl: '/session' }, {}],
      },
      async (fake, url) => {
        const driver = new PageDriver(fake)

        driver.targetId = 'target-1'

        await expect(driver.navigateForOrigin(url, { loadCheckMs: 0 })).resolves.toBeUndefined()

        const redirectUrl = `${new URL(url).origin}/session`

        expect(fake.navigateCalls).toHaveLength(2)
        expect(driver.navigations[0]?.targetUrl).toBe(redirectUrl)
        expect(driver.navigations[1]?.targetUrl).toBe(url)
      },
    )
  }, 2_000)

  it('continues when an aborted navigation leaves the target on the origin', async () => {
    await withFake(
      {
        navigates: [{}, { errorText: 'net::ERR_ABORTED', frameUrl: null }],
      },
      async (fake, url) => {
        const driver = new PageDriver(fake)

        driver.targetId = 'target-1'

        await expect(driver.navigateForOrigin(url, { loadCheckMs: 0 })).resolves.toBeUndefined()

        // The health document already holds the origin, so the abort is not retried.
        expect(fake.navigateCalls).toHaveLength(2)
      },
    )
  }, 2_000)

  it('retries an aborted navigation once when the target is off the origin', async () => {
    await withFake(
      {
        navigates: [{ errorText: 'net::ERR_ABORTED', frameUrl: null }, {}, {}],
      },
      async (fake, url) => {
        const driver = new PageDriver(fake)

        driver.targetId = 'target-1'

        await expect(driver.navigateForOrigin(url, { loadCheckMs: 0 })).resolves.toBeUndefined()

        const healthUrl = `${new URL(url).origin}/api/health`

        expect(fake.navigateCalls).toEqual([healthUrl, healthUrl, url])
      },
    )
  }, 2_000)
})
