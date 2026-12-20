import { gotoTab, openApp, waitForToastsToClear } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const ROW_ID = 'minimax-h3-max'
const ROW_SELECTOR = `[data-model-menu] [data-demo-model="${ROW_ID}"]`

export const widths = [1440, 2560]

export const globs = [
  'src/core/presets/video/minimax/**',
  'src/core/presets/index.ts',
  'src/features/generator/**',
  'src/features/shared/ModelIcon.tsx',
]

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  const shot = await driver.captureScreenshot(`${name}-${String(context.width)}`)

  console.log(`# proof ${shot}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function openPicker(driver) {
  const trigger = '[data-demo-model-trigger="video"]'

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(trigger)})`,
    WAIT_MS,
    'the video model chip',
  )
  await driver.click(trigger)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the video model picker',
  )
}

function popoverOpenExpression(marker) {
  return `[...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((wrapper) => {
    return wrapper.getClientRects().length > 0 &&
      wrapper.querySelector('button') !== null &&
      wrapper.innerText.includes(${JSON.stringify(marker)})
  })`
}

async function readPopover(driver, marker) {
  return driver.evaluate(`(() => {
    const wrappers = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')]
      .filter((wrapper) => {
        return wrapper.getClientRects().length > 0 &&
          wrapper.querySelector('button') !== null &&
          wrapper.innerText.includes(${JSON.stringify(marker)})
      })
    const wrapper = wrappers[wrappers.length - 1]
    if (wrapper === undefined) return { missing: true }
    const content = wrapper.firstElementChild ?? wrapper
    const optionTexts = [...content.querySelectorAll('button')].map((button) => {
      return button.innerText.trim()
    }).filter((text) => {
      return text !== ''
    })
    const sliders = [...content.querySelectorAll('[role="slider"]')].map((slider) => {
      return {
        min: slider.getAttribute('aria-valuemin'),
        max: slider.getAttribute('aria-valuemax'),
      }
    })
    return { missing: false, optionTexts, sliders }
  })()`)
}

async function assertPopover(context, params) {
  const { driver, name, marker, triggerPrefix, options, rejected = [], slider = null } = params

  const clicked = await driver.evaluate(`(() => {
    const trigger = [...document.querySelectorAll('button')].find((button) => {
      const label = button.getAttribute('aria-label') ?? ''
      return label.startsWith(${JSON.stringify(triggerPrefix)}) &&
        button.getClientRects().length > 0
    })
    if (trigger === undefined) return false
    trigger.click()
    return true
  })()`)

  assert(clicked, `${name}: trigger missing`)
  await driver.waitFor(popoverOpenExpression(marker), WAIT_MS, `${name} popover`)
  const info = await readPopover(driver, marker)

  assert(info.missing === false, `${name}: popover missing ${JSON.stringify(info)}`)

  for (const option of options) {
    const found = info.optionTexts.some((text) => {
      return text === option || text.startsWith(option)
    })

    assert(
      found,
      `${name}: option ${JSON.stringify(option)} missing from ${JSON.stringify(info.optionTexts)}`,
    )
  }

  for (const option of rejected) {
    const found = info.optionTexts.some((text) => {
      return text === option || text.startsWith(option)
    })

    assert(
      !found,
      `${name}: unexpected option ${JSON.stringify(option)} in ${JSON.stringify(info.optionTexts)}`,
    )
  }

  if (slider !== null) {
    const control = info.sliders[0]

    assert(control !== undefined, `${name}: slider missing ${JSON.stringify(info)}`)
    assert(
      Number(control.min) === slider.min && Number(control.max) === slider.max,
      `${name}: slider range ${JSON.stringify(control)}`,
    )
  }

  await captureDpr2(context, driver, name)

  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await driver.waitFor(`!${popoverOpenExpression(marker)}`, WAIT_MS, `${name} close`)

  // Radix restores focus in a timeout, which would close the next popover.
  await driver.waitFor(
    `(() => {
      const active = document.activeElement
      return active instanceof HTMLElement &&
        (active.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(triggerPrefix)})
    })()`,
    WAIT_MS,
    `${name} focus returned`,
  )
}

async function runCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await openPicker(driver)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(ROW_SELECTOR)})`,
    WAIT_MS,
    'the minimax-h3-max picker row',
  )

  const rowInfo = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(ROW_SELECTOR)})
    if (row === null) return null
    row.scrollIntoView({ block: 'center' })
    const brand = row.querySelector('[data-brand="minimax"]')
    const mask = brand instanceof HTMLElement ? brand.querySelector('span[aria-hidden]') : null
    const title = row.querySelector('[data-model-title]')?.textContent?.trim() ?? ''
    const price = row.querySelector('[data-price-slot]')?.textContent?.trim() ?? ''
    return {
      title,
      price,
      hasBrand: brand !== null,
      maskImage: mask instanceof HTMLElement ? mask.style.maskImage : '',
    }
  })()`)

  assert(rowInfo !== null, 'the minimax-h3-max row disappeared')
  assert(rowInfo.title === 'MiniMax H3 Max', `row title was ${JSON.stringify(rowInfo.title)}`)
  assert(rowInfo.hasBrand, 'the row is missing the MiniMax brand icon')
  assert(
    rowInfo.maskImage.includes('/brand-icons/minimax.svg') ||
      rowInfo.maskImage.includes('/brand-icons/minimax'),
    `the row brand mask was ${JSON.stringify(rowInfo.maskImage)}`,
  )

  await captureDpr2(context, driver, 'picker-minimax-h3-max')

  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(ROW_SELECTOR)})
    if (row === null) return false
    row.click()
    return true
  })()`)

  assert(clicked, 'could not select minimax-h3-max')
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-prompt-chip="audio"]')`,
    WAIT_MS,
    'the audio chip',
  )

  const audio = await driver.evaluate(`(() => {
    const chip = document.querySelector('[data-prompt-chip="audio"]')
    if (chip === null) return null
    return {
      tag: chip.tagName,
      text: chip.innerText.trim(),
      label: chip.getAttribute('aria-label'),
      pressed: chip.getAttribute('aria-pressed'),
      isButton: chip.tagName === 'BUTTON',
      isDisabled: chip.disabled === true,
    }
  })()`)

  assert(audio !== null, 'the audio chip is missing')
  assert(audio.text === 'Off', `audio chip text was ${JSON.stringify(audio.text)}`)
  assert(audio.label === 'Audio off', `audio chip label was ${JSON.stringify(audio.label)}`)
  assert(!audio.isButton, `audio chip should not be a button: ${JSON.stringify(audio)}`)
  assert(audio.pressed === 'false', `audio chip aria-pressed was ${JSON.stringify(audio.pressed)}`)

  const hasSeed = await driver.evaluate(`window.__e2e.exists('[data-prompt-chip="seed"]')`)

  assert(!hasSeed, 'the seed control should be absent')

  await driver.waitFor(
    `window.__e2e.exists('button[aria-label^="Resolution "]')`,
    WAIT_MS,
    'the resolution control',
  )
  await assertPopover(context, {
    driver,
    name: 'minimax-h3-max-resolution',
    marker: '480p',
    triggerPrefix: 'Resolution ',
    options: ['480p', '768p'],
    rejected: ['2K', '720p', '1080p', '4K'],
  })
  await assertPopover(context, {
    driver,
    name: 'minimax-h3-max-aspect',
    marker: '21:9',
    triggerPrefix: 'Aspect ratio',
    options: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    rejected: ['2:1', '9:21'],
  })
  await assertPopover(context, {
    driver,
    name: 'minimax-h3-max-duration',
    marker: 'Duration',
    triggerPrefix: 'Duration ',
    options: ['5s', '10s', '15s'],
    rejected: ['2s', '30s'],
    slider: { min: 5, max: 15 },
  })

  await driver.clickText('Frames')
  await driver.waitFor(
    `window.__e2e.exists('[data-frame-slot-trigger]')`,
    WAIT_MS,
    'the frame slots',
  )
  const frameText = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-frame-slot-trigger]')].map((node) => {
      return node.innerText.trim()
    }).join(' ')
  })()`)

  assert(
    frameText.includes('Start frame') && frameText.includes('End frame'),
    `frame slots were ${JSON.stringify(frameText)}`,
  )
}

export const minimaxMaxCases = [
  {
    name: 'models/picker-minimax-h3-max',
    run: runCase,
    needsSeed: false,
    fresh: true,
  },
]
