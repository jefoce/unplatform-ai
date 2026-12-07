import { gotoTab, openApp, pickerTab, resetLocal, setPrompt, waitPicker } from '../lib/dom.mjs'
import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const DPR = 2

const MASK_BUTTON = '[aria-label="Mask"]'

/**
 * Reports an opaque fill that is not one of the root color tokens.
 * The tokens are read live, so the platform overrides count as allowed.
 */
function opaqueFillExpression() {
  return `(() => {
    function channels(hex) {
      const value = hex.slice(1)
      const full =
        value.length === 3 || value.length === 4
          ? [...value].map((part) => part + part).join('')
          : value
      const red = Number.parseInt(full.slice(0, 2), 16)
      const green = Number.parseInt(full.slice(2, 4), 16)
      const blue = Number.parseInt(full.slice(4, 6), 16)
      return [red, green, blue].join(',')
    }
    const rootStyle = getComputedStyle(document.documentElement)
    const allowed = new Set()
    for (let index = 0; index < rootStyle.length; index += 1) {
      const name = rootStyle[index]
      if (!name.startsWith('--color-')) continue
      const value = rootStyle.getPropertyValue(name)
      for (const hex of value.match(/#[0-9a-fA-F]{3,8}/g) ?? []) {
        allowed.add(channels(hex))
      }
      for (const rgb of value.match(/rgba?\\([^)]*\\)/g) ?? []) {
        const parts = (rgb.match(/[\\d.]+/g) ?? []).map(Number)
        allowed.add(parts.slice(0, 3).join(','))
      }
    }
    const button = document.querySelector(${JSON.stringify(MASK_BUTTON)})
    if (button === null) return 'missing'
    const color = getComputedStyle(button).backgroundColor
    const match = color.match(/^rgb\\((\\d+), (\\d+), (\\d+)\\)$/)
    if (match === null) return null
    const [red, green, blue] = match.slice(1).map(Number)
    if (allowed.has([red, green, blue].join(','))) return null
    return color
  })()`
}

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)
  console.log(`# screenshot ${file}`)
}

async function assertFill(driver, state) {
  const fill = await driver.evaluate(opaqueFillExpression())

  if (fill === 'missing') {
    throw new Error(`The Mask button is missing in the ${state} state`)
  }

  if (fill !== null) {
    throw new Error(
      `The Mask button paints an opaque non-token fill in the ${state} state: ${fill}`,
    )
  }
}

async function openImageBar(context) {
  await openApp(context)
  await resetLocal(context.driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(context.driver, 'Image')
  await selectLocalImageModel(context.driver)
  await setPrompt(context.driver, 'paint the subject')
}

async function setMask(context) {
  const { driver } = context

  await driver.clickLabel('Mask')
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
    WAIT_MS,
    'a generation tile for the mask primary',
  )
  await clickFirstGeneration(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    WAIT_MS,
    'the mask reference card',
  )
}

/**
 * The Mask button keeps a token fill in idle, mask set, hover and focus.
 */
async function maskButtonStatesCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e mask button ${String(Date.now())}`)

  try {
    await openImageBar(context)
    await driver.setViewport(context.width, context.height, DPR)
    await assertFill(driver, 'idle')
    await shoot(driver, 'mask-button-idle')

    await setMask(context)
    const active = await driver.evaluate(`(() => {
      const button = document.querySelector(${JSON.stringify(MASK_BUTTON)})
      if (button === null) return null
      return {
        pressed: button.getAttribute('aria-pressed'),
        mask: button.getAttribute('data-mask-active'),
        disabled: button.disabled,
      }
    })()`)

    if (active === null || active.pressed !== 'true' || active.mask !== 'true' || active.disabled) {
      throw new Error(`The Mask button is not active with a mask set: ${JSON.stringify(active)}`)
    }

    await assertFill(driver, 'mask set')
    await shoot(driver, 'mask-button-active')

    await driver.hover(MASK_BUTTON)
    await assertFill(driver, 'hover')
    await shoot(driver, 'mask-button-hover')

    await driver.focus(MASK_BUTTON)
    await assertFill(driver, 'focus')
    await shoot(driver, 'mask-button-focus')
  } finally {
    await fetch(`${server.baseUrl}/api/images/${record.id}`, {
      method: 'DELETE',
      headers: { cookie: `upai_session=${server.token}` },
    })
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/image-generator/ImagePromptAddButtons.tsx']

export const maskButtonStateCases = [
  {
    name: 'mask/button-states',
    run: maskButtonStatesCase,
  },
]
