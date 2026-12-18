import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/options/**',
  'src/features/generator/panel/**',
  'src/features/image-generator/options/**',
  'src/ui/OptionPopover.tsx',
  'src/ui/Popover.tsx',
  'src/features/shared/GeneratePriceBlock.tsx',
  'src/features/generator/model/ModelPickerTrigger.tsx',
]

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  console.log(`# screenshot ${await driver.captureScreenshot(`${name}-${String(context.width)}`)}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function clickAriaPrefix(driver, prefix) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all('button').find((item) => {
      const label = item.getAttribute('aria-label') ?? ''
      return label.startsWith(${JSON.stringify(prefix)}) && item.getClientRects().length > 0
    })
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No visible control starts with ${JSON.stringify(prefix)}`)
  }
}

async function waitForPopover(driver, marker) {
  await driver.waitFor(
    `[...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((wrapper) => {
      return wrapper.getClientRects().length > 0 &&
        wrapper.querySelector('button') !== null &&
        wrapper.innerText.includes(${JSON.stringify(marker)})
    })`,
    WAIT_MS,
    `the popover containing ${JSON.stringify(marker)}`,
  )
}

async function closePopover(driver, triggerPrefix, marker) {
  await clickAriaPrefix(driver, triggerPrefix)
  await driver.waitFor(
    `![...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((wrapper) => {
      return wrapper.getClientRects().length > 0 &&
        wrapper.querySelector('button') !== null &&
        wrapper.innerText.includes(${JSON.stringify(marker)})
    })`,
    WAIT_MS,
    `the popover containing ${JSON.stringify(marker)} to close`,
  )
}

function optionFound(texts, option, isPrefix) {
  return texts.some((text) => {
    if (isPrefix) {
      return text === option || text.startsWith(`${option} `) || text.startsWith(`${option}\n`)
    }

    return text === option
  })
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
    const box = content.getBoundingClientRect()
    const buttons = [...content.querySelectorAll('button')]
    const texts = buttons.map((button) => button.innerText.trim())
    const allButtonsFit = buttons.every((button) => {
      const rect = button.getBoundingClientRect()
      return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1 &&
        rect.left >= box.left - 1 && rect.right <= box.right + 1
    })
    const scrollables = [content, ...content.querySelectorAll('*')].filter((node) => {
      const style = getComputedStyle(node)
      return /(auto|scroll)/u.test(style.overflowY)
    })
    const sliders = [...content.querySelectorAll('[role="slider"]')].map((slider) => {
      return {
        min: slider.getAttribute('aria-valuemin'),
        max: slider.getAttribute('aria-valuemax'),
        now: slider.getAttribute('aria-valuenow'),
      }
    })
    const groups = [...content.querySelectorAll('[role="radiogroup"]')].map((group) => {
      return {
        label: group.getAttribute('aria-label'),
        buttons: [...group.querySelectorAll('button[role="radio"]')].map((button) => {
          return button.innerText.trim()
        }),
      }
    })
    return {
      box: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
      viewport: { width: innerWidth, height: innerHeight },
      texts,
      groups,
      allButtonsFit,
      scrollable: scrollables.some((node) => {
        return node.scrollHeight > node.clientHeight + 1
      }),
      scrollHeight: Math.max(0, ...scrollables.map((node) => {
        return node.scrollHeight
      })),
      clientHeight: Math.max(0, ...scrollables.map((node) => {
        return node.clientHeight
      })),
      sliders,
    }
  })()`)
}

async function assertPopover(context, params) {
  const {
    driver,
    name,
    marker,
    label,
    triggerPrefix,
    options = [],
    rejected = [],
    optionCount = null,
    radioGroup = null,
    expectVisible = true,
    expectScrollable = false,
    slider = null,
    isPrefix = false,
  } = params

  await clickAriaPrefix(driver, triggerPrefix)
  await waitForPopover(driver, marker)

  const info = await readPopover(driver, marker)

  if (info.missing === true) {
    throw new Error(`${label}: the popover was not found`)
  }

  const { box, viewport } = info

  if (
    box.left < -0.5 ||
    box.top < -0.5 ||
    box.right > viewport.width + 0.5 ||
    box.bottom > viewport.height + 0.5
  ) {
    throw new Error(`${label}: the popover is outside the viewport ${JSON.stringify(info)}`)
  }

  const optionTexts = info.texts

  if (radioGroup !== null && optionCount !== null && optionTexts.length !== optionCount) {
    throw new Error(
      `${label}: expected ${String(optionCount)} options, got ${String(optionTexts.length)}`,
    )
  }

  for (const option of options) {
    if (!optionFound(optionTexts, option, isPrefix)) {
      throw new Error(
        `${label}: missing option ${JSON.stringify(option)} in ${JSON.stringify(optionTexts)}`,
      )
    }
  }

  for (const option of rejected) {
    if (optionFound(optionTexts, option, isPrefix)) {
      throw new Error(
        `${label}: unexpected option ${JSON.stringify(option)} in ${JSON.stringify(optionTexts)}`,
      )
    }
  }

  if (expectVisible && !info.allButtonsFit) {
    throw new Error(`${label}: an option button is clipped ${JSON.stringify(info)}`)
  }

  if (expectScrollable) {
    if (!info.scrollable && !info.allButtonsFit) {
      throw new Error(`${label}: the popover neither scrolls nor fits ${JSON.stringify(info)}`)
    }
  }

  if (slider !== null) {
    const control = info.sliders[0]

    if (control === undefined) {
      throw new Error(`${label}: the slider is missing ${JSON.stringify(info)}`)
    }

    if (Number(control.min) !== slider.min || Number(control.max) !== slider.max) {
      throw new Error(
        `${label}: slider range ${JSON.stringify(control)}, wanted ${JSON.stringify(slider)}`,
      )
    }
  }

  await captureDpr2(context, driver, name)
  await closePopover(driver, triggerPrefix, marker)
}

async function selectModel(context, kind, id) {
  const { driver } = context
  const trigger = `[data-demo-model-trigger="${kind}"]`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(trigger)})`,
    WAIT_MS,
    `${kind} model chip`,
  )
  await driver.click(trigger)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${kind} model picker`,
  )
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]') !== null`,
    WAIT_MS,
    `${id} model row`,
  )
  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]')
    if (row === null) return false
    row.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`Could not select model ${id}`)
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${id} picker to close`,
  )
}

async function readAudioChip(driver) {
  return driver.evaluate(`(() => {
    const chip = document.querySelector('[data-prompt-chip="audio"]')
    if (chip === null) return null
    return {
      disabled: chip.disabled === true,
      pressed: chip.getAttribute('aria-pressed'),
      text: chip.innerText.trim(),
    }
  })()`)
}

async function assertFixedAudio(driver, label) {
  const audio = await readAudioChip(driver)

  if (audio === null || !audio.disabled || audio.pressed !== 'true') {
    throw new Error(`${label}: audio should be a fixed on chip, read ${JSON.stringify(audio)}`)
  }
}

async function assertToggleAudio(driver, label) {
  const audio = await readAudioChip(driver)

  if (audio === null || audio.disabled || audio.pressed === null) {
    throw new Error(`${label}: audio should be a toggle chip, read ${JSON.stringify(audio)}`)
  }
}

async function assertSeedAbsent(driver, label) {
  const present = await driver.evaluate(`window.__e2e.exists('[data-prompt-chip="seed"]')`)

  if (present) {
    throw new Error(`${label}: the seed control should be absent`)
  }
}

async function selectVideoModel(context, id) {
  await selectModel(context, 'video', id)
}

async function selectImageModel(context, id) {
  await selectModel(context, 'image', id)
}

async function checkFluxVideo(context) {
  const { driver } = context
  const label = 'flux-3-1-video'

  await selectVideoModel(context, 'flux-3-1-video')
  const qualityLabel = await driver.evaluate(
    `document.querySelector('button[aria-label^="Quality:"]')?.getAttribute('aria-label') ?? ''`,
  )

  if (!qualityLabel.includes('Quality: High')) {
    throw new Error(`${label}: quality should default to High, saw ${JSON.stringify(qualityLabel)}`)
  }

  await assertPopover(context, {
    driver,
    name: 'r51-video-flux-3-1-video-quality',
    marker: 'Quality',
    label: `${label} quality`,
    triggerPrefix: 'Quality:',
    radioGroup: 'Quality',
    options: ['Low', 'High'],
    optionCount: 2,
  })
  await assertPopover(context, {
    driver,
    name: 'r51-video-flux-3-1-video-aspect',
    marker: '2:1',
    label: `${label} aspect`,
    triggerPrefix: 'Aspect ratio',
    options: ['2:1', '9:21'],
    rejected: [],
  })
  await assertPopover(context, {
    driver,
    name: 'r51-video-flux-3-1-video-duration',
    marker: 'Duration',
    label: `${label} duration`,
    triggerPrefix: 'Duration ',
    options: ['5s', '10s', '15s', '20s'],
    slider: { min: 5, max: 20 },
  })
  await assertFixedAudio(driver, label)
  await assertSeedAbsent(driver, label)

  await driver.clickText('Frames')
  await driver.waitFor(
    `window.__e2e.exists('[data-frame-slot-trigger]')`,
    WAIT_MS,
    `${label} frame slot`,
  )
  const frameText = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-frame-slot-trigger]')].map((node) => {
      return node.innerText.trim()
    }).join(' ')
  })()`)

  if (!frameText.includes('Start frame') || frameText.includes('End frame')) {
    throw new Error(`${label}: end frame slot should be absent, saw ${JSON.stringify(frameText)}`)
  }

  await captureDpr2(context, driver, 'r51-video-flux-3-1-video-frames')
}

async function checkSeedance25(context) {
  await selectVideoModel(context, 'seedance-2.5')
  await assertPopover(context, {
    driver: context.driver,
    name: 'r51-video-seedance-2-5-resolution',
    marker: '1080p',
    label: 'seedance-2.5 resolution',
    triggerPrefix: 'Resolution ',
    options: ['1080p'],
    isPrefix: true,
  })
}

async function checkSeedanceMini(context) {
  await selectVideoModel(context, 'seedance-2.0-mini')
  await assertPopover(context, {
    driver: context.driver,
    name: 'r51-video-seedance-2-0-mini-aspect',
    marker: '9:21',
    label: 'seedance-2.0-mini aspect',
    triggerPrefix: 'Aspect ratio',
    options: ['9:21'],
  })
}

async function checkGeminiOmni(context) {
  const { driver } = context

  await selectVideoModel(context, 'gemini-omni-1.2-flash')
  await assertPopover(context, {
    driver,
    name: 'r51-video-gemini-omni-resolution',
    marker: '360p',
    label: 'gemini-omni resolution',
    triggerPrefix: 'Resolution ',
    options: ['360p', '720p', '1080p', '4K'],
    rejected: ['480p', '2K'],
    isPrefix: true,
  })
  await assertPopover(context, {
    driver,
    name: 'r51-video-gemini-omni-duration',
    marker: 'Duration',
    label: 'gemini-omni duration',
    triggerPrefix: 'Duration ',
    options: ['3s', '15s'],
  })
  await assertFixedAudio(driver, 'gemini-omni')
}

async function checkMinimaxVideo(context) {
  const { driver } = context

  await selectVideoModel(context, 'minimax-h3')
  await assertPopover(context, {
    driver,
    name: 'r51-video-minimax-h3-resolution',
    marker: '2K',
    label: 'minimax-h3 resolution',
    triggerPrefix: 'Resolution ',
    options: ['2K'],
    rejected: ['480p', '720p', '1080p', '4K'],
    isPrefix: true,
  })
  await assertPopover(context, {
    driver,
    name: 'r51-video-minimax-h3-aspect',
    marker: '21:9',
    label: 'minimax-h3 aspect',
    triggerPrefix: 'Aspect ratio',
    options: ['21:9'],
  })
  await assertPopover(context, {
    driver,
    name: 'r51-video-minimax-h3-duration',
    marker: 'Duration',
    label: 'minimax-h3 duration',
    triggerPrefix: 'Duration ',
    options: ['5s', '10s', '15s'],
    rejected: ['2s', '30s'],
    slider: { min: 5, max: 15 },
  })
  await assertSeedAbsent(driver, 'minimax-h3')
  await assertToggleAudio(driver, 'minimax-h3')
}

async function checkWanVideo(context) {
  const { driver } = context

  await selectVideoModel(context, 'wan-3.0')
  await assertPopover(context, {
    driver,
    name: 'r51-video-wan-3-0-aspect',
    marker: '21:9',
    label: 'wan-3.0 aspect',
    triggerPrefix: 'Aspect ratio',
    options: ['21:9'],
  })
  await assertToggleAudio(driver, 'wan-3.0')
}

async function checkGptImage26(context, id) {
  const { driver } = context

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-quality`,
    marker: 'Quality',
    label: `${id} quality`,
    triggerPrefix: 'Quality:',
    radioGroup: 'Quality',
    options: ['Auto', 'Low', 'Medium', 'High', 'Extra High', 'Max'],
    optionCount: 6,
  })
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-aspect`,
    marker: '3:1',
    label: `${id} aspect`,
    triggerPrefix: 'Aspect:',
    radioGroup: 'Aspect',
    options: ['3:1', '1:3'],
    optionCount: 15,
    expectVisible: false,
    expectScrollable: true,
  })
}

async function checkGeminiNanoBanana3(context) {
  const { driver } = context
  const id = 'gemini-nano-banana-3'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-resolution`,
    marker: '8K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['8K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-background`,
    marker: 'Background',
    label: `${id} background`,
    triggerPrefix: 'Background:',
    radioGroup: 'Background',
    options: ['Auto', 'Transparent', 'Opaque'],
    optionCount: 3,
  })
}

async function checkMinimaxImage(context) {
  const { driver } = context
  const id = 'minimax-h3-image'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-resolution`,
    marker: '4K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['4K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-aspect`,
    marker: 'Auto',
    label: `${id} aspect`,
    triggerPrefix: 'Aspect:',
    radioGroup: 'Aspect',
    options: ['Auto'],
    optionCount: 24,
    expectVisible: false,
    expectScrollable: true,
  })
}

async function checkSeedream55(context) {
  const { driver } = context
  const id = 'seedream-5-5'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-resolution`,
    marker: '1.5K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['1.5K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-background`,
    marker: 'Background',
    label: `${id} background`,
    triggerPrefix: 'Background:',
    radioGroup: 'Background',
    options: ['Auto', 'Transparent', 'Opaque'],
    optionCount: 3,
  })
  await assertSeedAbsent(driver, id)
}

async function checkSeedreamFlash(context) {
  const { driver } = context
  const id = 'seedream-5-0-flash'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-resolution`,
    marker: '1.5K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['1.5K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertSeedAbsent(driver, id)
}

async function checkSeedreamPro(context) {
  const { driver } = context
  const id = 'seedream-5-0-pro'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-resolution`,
    marker: '1.5K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['1.5K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-background`,
    marker: 'Background',
    label: `${id} background`,
    triggerPrefix: 'Background:',
    radioGroup: 'Background',
    options: ['Auto', 'Transparent', 'Opaque'],
    optionCount: 3,
  })
}

async function checkFluxImage31(context) {
  const { driver } = context
  const id = 'flux-3-1-image'

  await selectImageModel(context, id)
  const qualityLabel = await driver.evaluate(
    `document.querySelector('button[aria-label^="Quality:"]')?.getAttribute('aria-label') ?? ''`,
  )

  if (!qualityLabel.includes('Quality: High')) {
    throw new Error(`${id}: quality should default to High, saw ${JSON.stringify(qualityLabel)}`)
  }

  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-resolution`,
    marker: '2.5K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['2.5K', '3.5K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertPopover(context, {
    driver,
    name: `r51-image-${id}-quality`,
    marker: 'Quality',
    label: `${id} quality`,
    triggerPrefix: 'Quality:',
    radioGroup: 'Quality',
    options: ['Low', 'High'],
    optionCount: 2,
  })
}

async function videoOptionsCase(context) {
  await openApp(context)
  await gotoTab(context.driver, 'Video')
  await checkFluxVideo(context)
  await checkSeedance25(context)
  await checkSeedanceMini(context)
  await checkGeminiOmni(context)
  await checkMinimaxVideo(context)
  await checkWanVideo(context)
}

async function imageOptionsCase(context) {
  await openApp(context)
  await gotoTab(context.driver, 'Image')
  await checkGptImage26(context, 'gpt-image-2.6-flare')
  await checkGptImage26(context, 'gpt-image-2.6-sunburst')
  await checkGeminiNanoBanana3(context)
  await checkMinimaxImage(context)
  await checkSeedream55(context)
  await checkSeedreamFlash(context)
  await checkSeedreamPro(context)
  await checkFluxImage31(context)
}

export const r51OptionCases = [
  {
    name: 'r51/video-options-all',
    run: videoOptionsCase,
    needsSeed: false,
  },
  {
    name: 'r51/image-options-all',
    run: imageOptionsCase,
    needsSeed: false,
  },
]
