import sharp from 'sharp'

import { clipRect } from '../lib/cdp-limits.mjs'
import { openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const BRAND_ICON = '[data-demo-model-trigger="video"] [data-brand]'
const KEY = 'OPENROUTER_API_KEY'
const STORED_KEY = 'sk-or-v1-keychain-1234'

async function assertIconPaints(driver, name) {
  const rect = await driver.evaluate(`(() => {
    const icon = document.querySelector(${JSON.stringify(BRAND_ICON)})
    if (icon === null) return null
    const box = icon.getBoundingClientRect()
    return {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      brand: icon.getAttribute('data-brand'),
    }
  })()`)

  if (rect === null) {
    throw new Error('the video model brand icon is missing')
  }

  const clip = clipRect(rect)
  const file = await driver.captureScreenshot(name, clip)
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let min = 255
  let max = 0
  let painted = 0

  for (let index = 0; index < info.width * info.height; index += 1) {
    const offset = index * 3
    const luma = 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2]
    min = Math.min(min, luma)
    max = Math.max(max, luma)
    if (luma > 80) {
      painted += 1
    }
  }

  console.log(
    `# proof ${file} brand=${String(rect.brand)} painted=${String(painted)} range=${String(Math.round(max - min))}`,
  )

  if (max - min < 60 || painted < 8) {
    throw new Error(
      `brand icon ${String(rect.brand)} did not paint: painted=${String(painted)} range=${String(Math.round(max - min))} in ${file}`,
    )
  }
}

async function blockedRequestCase(context) {
  const { driver, width } = context

  await driver.send('Network.enable')
  await driver.send('Network.setBlockedURLs', { urls: ['*/brand-icons/*'] })
  await openApp(context)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(BRAND_ICON)})`,
    WAIT_MS,
    'the video model brand icon',
  )
  await driver.evaluate(`new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(resolve)
    })
  })`)
  await assertIconPaints(driver, `brand-icon-blocked-${String(width)}`)
}

async function keychainPromptCase(context) {
  const { driver, width } = context

  await openApp(context)
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes('Keychain access')
    })`,
    WAIT_MS,
    'the keychain access prompt',
  )
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(BRAND_ICON)})`,
    WAIT_MS,
    'the video model brand icon behind the keychain prompt',
  )
  await assertIconPaints(driver, `brand-icon-keychain-${String(width)}`)
}

export const widths = [1440]

export const globs = [
  'scripts/minify-brand-icons.mjs',
  'src/core/brand-icons.ts',
  'src/core/brands.ts',
  'src/features/shared/ModelIcon.tsx',
]

export const cases = [
  {
    name: 'brand-icons/paint-blocked',
    run: blockedRequestCase,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'brand-icons/paint-keychain-prompt',
    run: keychainPromptCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'needs-access',
      E2E_MOCK_OS: 'macos',
      E2E_MOCK_SECRETS: JSON.stringify({ [KEY]: STORED_KEY }),
    },
  },
]
