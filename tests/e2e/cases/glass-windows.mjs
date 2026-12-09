import { gotoTab, openApp, resetLocal, setView } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WINDOWS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36'
const GLASS_STORE = STORAGE_KEYS.glassLevel
const DPR = 2
const DPR_WAIT_MS = 5_000

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function surfaceFilterExpression() {
  return `(() => {
    const el = document.querySelector('[data-landmark="prompt-bar-surface"]')
    if (el === null) return null
    const style = getComputedStyle(el)
    return {
      filter: (style.backdropFilter || style.webkitBackdropFilter || 'none').trim(),
      level: document.documentElement.dataset.glass ?? null,
      os: document.documentElement.dataset.os ?? null,
    }
  })()`
}

async function windowsBlur(context) {
  const { driver, width, height } = context
  const originalUserAgent = await driver.evaluate('navigator.userAgent')

  await driver.send('Emulation.setUserAgentOverride', {
    userAgent: WINDOWS_UA,
    platform: 'Win32',
    acceptLanguage: 'en-US,en',
  })

  try {
    await context.fixture('savedImage')
    await openApp(context)
    await resetLocal(driver, [GLASS_STORE])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `document.documentElement.dataset.os === 'windows'`,
      10_000,
      'data-os windows',
    )
    await driver.waitFor(
      `document.documentElement.dataset.glass === 'full'`,
      10_000,
      'data-glass full',
    )

    const surface = await driver.evaluate(surfaceFilterExpression())

    assert(surface !== null, 'No prompt bar surface')
    assert(surface.os === 'windows', `The panel reports ${String(surface.os)}`)
    assert(
      surface.filter.includes('blur('),
      `Windows ${String(width)} panel filter is ${surface.filter}`,
    )
    assert(
      surface.filter.includes('glass-refraction'),
      `Windows ${String(width)} panel filter misses glass-refraction: ${surface.filter}`,
    )

    await driver.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: DPR,
      mobile: false,
    })
    await driver.waitFor(
      `window.devicePixelRatio === ${String(DPR)}`,
      DPR_WAIT_MS,
      'the DPR 2 view',
    )

    const shot = await driver.captureScreenshot(`glass-windows-${String(width)}`)

    console.log(
      `glass/windows-blur: width=${String(width)} filter=${surface.filter} screenshot=${shot}`,
    )
  } finally {
    await driver.send('Emulation.clearDeviceMetricsOverride').catch(() => null)
    await driver.send('Emulation.setUserAgentOverride', { userAgent: originalUserAgent })
  }
}

export const widths = [1440, 2560]

export const globs = ['src/app/globals.css', 'src/lib/use-glass-probe.ts', 'src/lib/glass-store.ts']

export const windowsGlassCases = [{ name: 'glass/windows-blur', run: windowsBlur }]
