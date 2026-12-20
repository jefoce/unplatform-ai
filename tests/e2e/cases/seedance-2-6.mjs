import { gotoTab, openApp, replacePrompt, waitForToastsToClear } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const ROW_ID = 'seedance-2.6'
const ROW_SELECTOR = `[data-model-menu] [data-demo-model="${ROW_ID}"]`
const RESOLUTIONS = [
  { value: '720p', price: '$1.26' },
  { value: '1080p', price: '$3.11' },
  { value: '4K', price: '$5.05' },
]
const ASPECTS = ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9']
const DURATIONS = ['4s', '5s', '8s', '10s', '15s', '20s', '30s']

export const widths = [1440, 2560]

export const globs = [
  'public/brand-icons/bytedance.svg',
  'src/core/brand-icons.ts',
  'src/core/brands.ts',
  'src/core/media/output-size.ts',
  'src/core/presets/common/**',
  'src/core/presets/video/seedance/**',
  'src/core/presets/index.ts',
  'src/core/pricing/lines-video.ts',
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

async function waitForPrice(driver, expected, label) {
  await driver.waitFor(
    `[...document.querySelectorAll('[data-landmark="generate-action"]')].some((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null &&
        node.querySelector('[data-price-final]')?.textContent?.trim() === ${JSON.stringify(expected)}
    })`,
    WAIT_MS,
    `${label} Generate price ${expected}`,
  )
}

async function clickTrigger(driver, prefix) {
  const clicked = await driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((node) => {
      return node.getClientRects().length > 0 &&
        (node.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(prefix)})
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, `no ${prefix} trigger`)
}

async function openPopover(driver, prefix) {
  await clickTrigger(driver, prefix)
  await driver.waitFor(
    `[...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((wrapper) => {
      return wrapper.getClientRects().length > 0 && wrapper.querySelector('button') !== null
    })`,
    WAIT_MS,
    `${prefix} popover`,
  )
}

async function readPopper(driver) {
  return driver.evaluate(`(() => {
    const wrappers = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')].filter((wrapper) => {
      return wrapper.getClientRects().length > 0 && wrapper.querySelector('button') !== null
    })
    const wrapper = wrappers[wrappers.length - 1]
    if (wrapper === undefined) return null
    const content = wrapper.firstElementChild ?? wrapper
    return {
      texts: [...content.querySelectorAll('button')].map((node) => {
        return node.innerText.trim()
      }),
      sliders: [...content.querySelectorAll('[role="slider"]')].map((slider) => {
        return {
          min: slider.getAttribute('aria-valuemin'),
          max: slider.getAttribute('aria-valuemax'),
        }
      }),
    }
  })()`)
}

async function closePopover(driver, prefix) {
  await clickTrigger(driver, prefix)
  await driver.waitFor(
    `![...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((wrapper) => {
      return wrapper.getClientRects().length > 0 && wrapper.querySelector('button') !== null
    })`,
    WAIT_MS,
    `${prefix} popover to close`,
  )
  await driver.waitFor(
    `(() => {
      const active = document.activeElement
      return active instanceof HTMLElement &&
        (active.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(prefix)})
    })()`,
    WAIT_MS,
    `${prefix} trigger to refocus`,
  )
}

function hasOption(texts, option) {
  return texts.some((text) => {
    return text === option || text.startsWith(`${option}\n`) || text.startsWith(`${option} `)
  })
}

async function assertOptions(driver, params) {
  const { prefix, options, rejected } = params
  await openPopover(driver, prefix)
  const info = await readPopper(driver)

  assert(info !== null, `${prefix} popover missing`)
  for (const option of options) {
    assert(
      hasOption(info.texts, option),
      `${prefix} missing ${option}: ${JSON.stringify(info.texts)}`,
    )
  }
  for (const option of rejected) {
    assert(!hasOption(info.texts, option), `${prefix} has ${option}: ${JSON.stringify(info.texts)}`)
  }
  return info
}

async function selectOption(driver, params) {
  const { prefix, option } = params
  await openPopover(driver, prefix)
  const clicked = await driver.evaluate(`(() => {
    const wrappers = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')].filter((wrapper) => {
      return wrapper.getClientRects().length > 0 && wrapper.querySelector('button') !== null
    })
    const wrapper = wrappers[wrappers.length - 1]
    if (wrapper === undefined) return false
    const content = wrapper.firstElementChild ?? wrapper
    const button = [...content.querySelectorAll('button')].find((node) => {
      const text = node.innerText.trim()
      return text === ${JSON.stringify(option)} || text.startsWith(${JSON.stringify(`${option}\n`)}) ||
        text.startsWith(${JSON.stringify(`${option} `)})
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, `no ${option} option in ${prefix}`)
  await driver.waitFor(
    `![...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((wrapper) => {
      return wrapper.getClientRects().length > 0 && wrapper.querySelector('button') !== null
    })`,
    WAIT_MS,
    `${prefix} popover to close after ${option}`,
  )
}

async function openVideoPicker(driver) {
  await driver.click('[data-demo-model-trigger="video"]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the video model picker',
  )
  await driver.waitFor(
    `document.querySelector(${JSON.stringify(ROW_SELECTOR)}) !== null`,
    WAIT_MS,
    'the Seedance 2.6 row',
  )
}

async function readAudioChip(driver) {
  return driver.evaluate(`(() => {
    const chip = document.querySelector('[data-prompt-chip="audio"]')
    if (chip === null) return null
    return {
      tag: chip.tagName.toLowerCase(),
      text: chip.innerText.trim(),
      label: chip.getAttribute('aria-label'),
      pressed: chip.getAttribute('aria-pressed'),
      disabled: chip.disabled === true,
    }
  })()`)
}

async function assertFrameSlots(driver) {
  await driver.clickText('Frames')
  await driver.waitFor(
    `window.__e2e.all('[data-frame-slot-trigger]').length === 2`,
    WAIT_MS,
    'two frame slots',
  )

  const text = await driver.evaluate(`(() => {
    return window.__e2e.all('[data-frame-slots]').map((node) => {
      return node.innerText.trim()
    }).join(' ')
  })()`)

  assert(
    text.includes('Start frame') && text.includes('End frame'),
    `frame slots were ${JSON.stringify(text)}`,
  )
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.all('[data-frame-slot-trigger]').length === 0`,
    WAIT_MS,
    'the References tab',
  )
}

async function runCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await openVideoPicker(driver)

  const rowInfo = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(ROW_SELECTOR)})
    if (row === null) return null
    row.scrollIntoView({ block: 'center' })
    const brand = row.querySelector('[data-brand="bytedance"]')
    const mask = brand?.querySelector('span') ?? null
    return {
      text: row.innerText.trim(),
      hasBrand: brand !== null,
      maskUrl: mask === null ? null : getComputedStyle(mask).maskImage,
    }
  })()`)

  assert(rowInfo !== null, 'the Seedance 2.6 row was missing')
  assert(rowInfo.hasBrand, `the ByteDance brand mark is missing ${JSON.stringify(rowInfo)}`)
  assert(
    (rowInfo.maskUrl ?? '').includes('/brand-icons/bytedance.svg'),
    `the ByteDance icon URL is wrong ${JSON.stringify(rowInfo)}`,
  )
  assert(rowInfo.text.includes('Seedance 2.6'), `row text was ${JSON.stringify(rowInfo.text)}`)

  await captureDpr2(context, driver, 'picker-seedance-2-6')

  const selected = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(ROW_SELECTOR)})
    if (row === null) return false
    row.click()
    return true
  })()`)

  assert(selected, 'could not select seedance-2.6')
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-prompt-chip="audio"]')`,
    WAIT_MS,
    'the Seedance 2.6 controls',
  )

  const tags = await driver.evaluate(`(() => {
    return {
      hasSeed: window.__e2e.exists('[data-prompt-chip="seed"]'),
      seedText: document.querySelector('[data-prompt-chip="seed"]')?.innerText?.trim() ?? null,
    }
  })()`)

  assert(tags.hasSeed, 'the seed control is missing')
  assert((tags.seedText ?? '').length > 0, `the seed chip text was ${JSON.stringify(tags)}`)

  const audio = await readAudioChip(driver)

  assert(
    audio !== null &&
      audio.tag === 'button' &&
      !audio.disabled &&
      audio.pressed === 'true' &&
      audio.text === 'On' &&
      audio.label === 'Audio on',
    `the audio toggle should default on ${JSON.stringify(audio)}`,
  )
  await driver.click('[data-prompt-chip="audio"]')
  await driver.waitFor(
    `document.querySelector('[data-prompt-chip="audio"]')?.getAttribute('aria-pressed') === 'false'`,
    WAIT_MS,
    'the audio toggle off',
  )
  const audioOff = await readAudioChip(driver)

  assert(
    audioOff !== null &&
      audioOff.text === 'Off' &&
      audioOff.label === 'Audio off' &&
      audioOff.pressed === 'false',
    `the audio toggle should show Off ${JSON.stringify(audioOff)}`,
  )
  await driver.click('[data-prompt-chip="audio"]')
  await driver.waitFor(
    `document.querySelector('[data-prompt-chip="audio"]')?.getAttribute('aria-pressed') === 'true'`,
    WAIT_MS,
    'the audio toggle on again',
  )
  const audioOn = await readAudioChip(driver)

  assert(
    audioOn !== null &&
      audioOn.text === 'On' &&
      audioOn.label === 'Audio on' &&
      audioOn.pressed === 'true',
    `the audio toggle should show On again ${JSON.stringify(audioOn)}`,
  )

  await assertOptions(driver, {
    prefix: 'Resolution ',
    options: RESOLUTIONS.map((item) => {
      return item.value
    }),
    rejected: ['480p', '2K'],
  })
  await closePopover(driver, 'Resolution ')

  await assertOptions(driver, {
    prefix: 'Aspect ratio ',
    options: ASPECTS,
    rejected: ['2:1', '9:21'],
  })
  await closePopover(driver, 'Aspect ratio ')

  const duration = await assertOptions(driver, {
    prefix: 'Duration ',
    options: DURATIONS,
    rejected: ['3s', '31s'],
  })

  assert(
    duration !== null &&
      duration.sliders.length === 1 &&
      duration.sliders[0]?.min === '4' &&
      duration.sliders[0]?.max === '30',
    `duration slider was ${JSON.stringify(duration)}`,
  )
  await closePopover(driver, 'Duration ')

  await assertFrameSlots(driver)
  await selectOption(driver, { prefix: 'Duration ', option: '5s' })
  await replacePrompt(driver, 'A rolling oak leaf in morning light')

  for (const item of RESOLUTIONS) {
    await selectOption(driver, { prefix: 'Resolution ', option: item.value })
    await waitForPrice(driver, item.price, `seedance-2.6 ${item.value}`)
    await captureDpr2(context, driver, `seedance-2-6-${item.value.toLowerCase()}`)
  }
}

export const seedance26Cases = [
  {
    name: 'models/picker-seedance-2-6',
    run: runCase,
    needsSeed: false,
    fresh: true,
  },
]
