import { gotoTab, openApp, waitForToastsToClear } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const ROW_ID = 'muse-image-2'
const ROW_SELECTOR = `[data-model-menu] [data-demo-model="${ROW_ID}"]`
const ASPECTS = [
  '1:1',
  '1:2',
  '1:3',
  '1:4',
  '2:1',
  '2:3',
  '3:1',
  '2.35:1',
  '3:2',
  '3:4',
  '4:1',
  '4:3',
  '4:5',
  '5:2',
  '5:4',
  '5:7',
  '7:5',
  '9:16',
  '16:9',
  '9:19.5',
  '19.5:9',
  '9:20',
  '20:9',
  '9:21',
  '21:9',
]
const RESOLUTIONS = ['512', '768', '1K', '1.5K', '2K', '2.5K', '3.5K', '4K']
const TOP_PROOF_RESOLUTIONS = ['512', '768', '1K', '1.5K', '2K', '2.5K']
const END_PROOF_RESOLUTIONS = ['2.5K', '3.5K', '4K']

export const widths = [1440, 2560]

export const globs = [
  'public/brand-icons/meta.svg',
  'src/core/brand-icons.ts',
  'src/core/brands.ts',
  'src/core/presets/common/**',
  'src/core/presets/image/meta/**',
  'src/core/presets/image/index.ts',
  'src/core/presets/image/types.ts',
  'src/features/generator/**',
  'src/features/image-generator/**',
  'src/features/shared/ModelIcon.tsx',
]

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function waitForPrice(driver, expected, label) {
  await driver.waitFor(
    `[...document.querySelectorAll('[data-landmark="generate-action"]')].some((node) => {
      const button = node.querySelector('button')
      return node.getClientRects().length > 0 && node.closest('[inert]') === null &&
        button !== null && button.getAttribute('aria-busy') !== 'true' &&
        node.querySelector('[data-price-final]')?.textContent?.trim() === ${JSON.stringify(expected)}
    })`,
    WAIT_MS,
    `${label} Generate price ${expected}`,
  )
}

async function assertGeneratePriceVisible(driver, expected, label) {
  const info = await driver.evaluate(`(() => {
    const action = [...document.querySelectorAll('[data-landmark="generate-action"]')].find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
    if (action === undefined) return null
    const button = action.querySelector('button')
    const price = action.querySelector('[data-price-final]')
    if (button === null || price === null) return { isMissing: true }
    const rect = price.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return {
      text: price.textContent?.trim() ?? null,
      isBusy: button.getAttribute('aria-busy') === 'true',
      width: rect.width,
      height: rect.height,
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      viewport: { width: innerWidth, height: innerHeight },
      isHit: hit !== null && (hit === price || price.contains(hit) || hit.contains(price)),
    }
  })()`)

  assert(info !== null && info.isMissing !== true, `${label}: Generate price is missing`)
  assert(info.text === expected, `${label}: Generate price was ${JSON.stringify(info.text)}`)
  assert(!info.isBusy, `${label}: Generate button is busy`)
  assert(
    info.width > 0 &&
      info.height > 0 &&
      info.rect.left >= -0.5 &&
      info.rect.top >= -0.5 &&
      info.rect.right <= info.viewport.width + 0.5 &&
      info.rect.bottom <= info.viewport.height + 0.5,
    `${label}: Generate price is outside the viewport ${JSON.stringify(info)}`,
  )
  assert(info.isHit, `${label}: Generate price is covered ${JSON.stringify(info)}`)
}

async function captureDpr2(context, driver, name, expectedPrice = null) {
  if (expectedPrice !== null) {
    await waitForPrice(driver, expectedPrice, name)
  }

  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)

  if (expectedPrice !== null) {
    await assertGeneratePriceVisible(driver, expectedPrice, name)
  }

  const shot = await driver.captureScreenshot(`${name}-${String(context.width)}`)

  console.log(`# proof ${shot}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function clickButtonLabel(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const button = document.querySelector('button[aria-label=${JSON.stringify(label)}]')
    if (button === null || button.disabled) return false
    button.click()
    return true
  })()`)

  assert(clicked, `could not click ${label}`)
}

async function openImagePicker(driver) {
  const trigger = '[data-demo-model-trigger="image"]'

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(trigger)})`,
    WAIT_MS,
    'the image model trigger',
  )
  await driver.click(trigger)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )
}

async function assertAspectPopover(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('[data-image-prompt-bar] button')].find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith('Aspect:')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, 'the aspect trigger was not found')
  await driver.waitFor(
    `window.__e2e.exists('[role="radiogroup"][aria-label="Aspect"]')`,
    WAIT_MS,
    'the aspect popover',
  )

  const info = await driver.evaluate(`(() => {
    const group = document.querySelector('[role="radiogroup"][aria-label="Aspect"]')
    if (group === null) return null
    const options = [...group.querySelectorAll('button[role="radio"]')].map((node) => {
      return node.innerText.trim()
    })
    const candidates = [group]
    let parent = group.parentElement
    while (parent !== null && parent !== document.body) {
      candidates.push(parent)
      parent = parent.parentElement
    }
    const scroller = candidates.find((node) => {
      return /(auto|scroll)/u.test(getComputedStyle(node).overflowY)
    })
    if (scroller === undefined) return { options, hasScroller: false }
    const before = scroller.scrollTop
    scroller.scrollTop = scroller.scrollHeight
    return {
      options,
      hasScroller: true,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
      canScroll: scroller.scrollHeight > scroller.clientHeight + 1,
      didScroll: scroller.scrollTop > before,
      overflowY: getComputedStyle(scroller).overflowY,
    }
  })()`)

  assert(info !== null, 'the aspect popover info was missing')
  assert(info.hasScroller, 'the aspect popover has no scroll container')
  assert(info.canScroll, `the aspect popover does not overflow ${JSON.stringify(info)}`)

  const expected = ASPECTS.join('\n')
  const actual = info.options.join('\n')

  assert(
    info.options.length === ASPECTS.length && actual === expected,
    `aspect options were ${JSON.stringify(info.options)}`,
  )
  assert(
    ['2.35:1', '19.5:9'].every((ratio) => {
      return info.options.includes(ratio)
    }),
    `missing decimal or extreme aspects ${JSON.stringify(info.options)}`,
  )
  assert(
    !info.options.includes('1:8') && !info.options.includes('8:1'),
    `removed aspects are still offered ${JSON.stringify(info.options)}`,
  )
  console.log(`# aspect-scroll ${JSON.stringify(info)}`)
}

async function closeImagePopover(driver, prefix, groupLabel) {
  const clicked = await driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('[data-image-prompt-bar] button')].find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(prefix)})
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, `the ${groupLabel} trigger was not found`)
  await driver.waitFor(
    `!window.__e2e.exists('[role="radiogroup"][aria-label="${groupLabel}"]')`,
    WAIT_MS,
    `the ${groupLabel} popover to close`,
  )
}

function resolutionPopoverScript(scrollMode) {
  return `(() => {
    const group = document.querySelector('[role="radiogroup"][aria-label="Resolution"]')
    if (group === null) return null
    const candidates = [group]
    let parent = group.parentElement
    while (parent !== null && parent !== document.body) {
      candidates.push(parent)
      parent = parent.parentElement
    }
    const scroller = candidates.find((node) => {
      return /(auto|scroll)/u.test(getComputedStyle(node).overflowY)
    })
    if (scroller === undefined) return null
    if (${JSON.stringify(scrollMode)} === 'top') scroller.scrollTop = 0
    if (${JSON.stringify(scrollMode)} === 'end') scroller.scrollTop = scroller.scrollHeight
    const box = scroller.getBoundingClientRect()
    const options = [...group.querySelectorAll('button[role="radio"]')].map((node) => {
      const rect = node.getBoundingClientRect()
      return {
        label: node.innerText.trim().split(/\\s+/u)[0],
        width: rect.width,
        height: rect.height,
        isInPopover: rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5 &&
          rect.top >= box.top - 0.5 && rect.bottom <= box.bottom + 0.5,
        isInViewport: rect.left >= -0.5 && rect.top >= -0.5 &&
          rect.right <= innerWidth + 0.5 && rect.bottom <= innerHeight + 0.5,
      }
    })
    return {
      options,
      scrollTop: scroller.scrollTop,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
      canScroll: scroller.scrollHeight > scroller.clientHeight + 1,
      isAtEnd: scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1,
      isPopoverInViewport: box.left >= -0.5 && box.top >= -0.5 &&
        box.right <= innerWidth + 0.5 && box.bottom <= innerHeight + 0.5,
    }
  })()`
}

function assertResolutionLayout(params) {
  const { info, visible, label, isEnd } = params

  assert(info !== null, `${label}: the resolution popover info was missing`)
  const labels = info.options.map((option) => {
    return option.label
  })

  assert(
    labels.length === RESOLUTIONS.length && labels.join('\n') === RESOLUTIONS.join('\n'),
    `${label}: resolution options were ${JSON.stringify(labels)}`,
  )
  assert(
    info.canScroll,
    `${label}: the resolution popover does not overflow ${JSON.stringify(info)}`,
  )
  assert(
    info.isPopoverInViewport,
    `${label}: the resolution popover is outside the viewport ${JSON.stringify(info)}`,
  )

  for (const expected of visible) {
    const option = info.options.find((item) => {
      return item.label === expected
    })

    assert(option !== undefined, `${label}: ${expected} was not rendered`)
    assert(
      option.isInPopover && option.isInViewport && option.width > 0 && option.height > 0,
      `${label}: ${expected} is outside the popover viewport ${JSON.stringify(option)}`,
    )
  }

  if (isEnd) {
    assert(info.isAtEnd, `${label}: the resolution popover did not scroll to the end`)
    assert(info.scrollTop > 0, `${label}: the resolution popover did not scroll`)

    return
  }

  assert(info.scrollTop <= 0.5, `${label}: the resolution popover is not at the top`)
}

async function assertResolutionPopover(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('[data-image-prompt-bar] button')].find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith('Resolution:')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, 'the resolution trigger was not found')
  await driver.waitFor(
    `window.__e2e.exists('[role="radiogroup"][aria-label="Resolution"]')`,
    WAIT_MS,
    'the resolution popover',
  )

  const info = await driver.evaluate(resolutionPopoverScript('top'))

  assertResolutionLayout({
    info,
    visible: TOP_PROOF_RESOLUTIONS,
    label: 'muse resolutions top',
    isEnd: false,
  })

  return info
}

async function runCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openImagePicker(driver)
  await driver.waitFor(
    `document.querySelector(${JSON.stringify(ROW_SELECTOR)}) !== null`,
    WAIT_MS,
    'the Muse Image 2 row',
  )

  const rowInfo = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(ROW_SELECTOR)})
    if (row === null) return null
    row.scrollIntoView({ block: 'center' })
    const brand = row.querySelector('[data-brand="meta"]')
    const mask = brand?.querySelector('span') ?? null
    return {
      text: row.innerText.trim(),
      hasBrand: brand !== null,
      maskUrl: mask === null ? null : getComputedStyle(mask).maskImage,
      price: row.querySelector('[data-price-slot]')?.textContent?.trim() ?? null,
    }
  })()`)

  assert(rowInfo !== null, 'the Muse Image 2 row was missing')
  assert(rowInfo.hasBrand, `the Meta brand mark is missing ${JSON.stringify(rowInfo)}`)
  assert(
    (rowInfo.maskUrl ?? '').includes('/brand-icons/meta.svg'),
    `the Meta icon URL is wrong ${JSON.stringify(rowInfo)}`,
  )
  assert(
    (rowInfo.price ?? '').includes('$0.01'),
    `picker price was ${JSON.stringify(rowInfo.price)}`,
  )
  assert(
    rowInfo.text.includes('8 resolutions') &&
      rowInfo.text.includes('25 aspect ratios') &&
      rowInfo.text.includes('up to 10 images') &&
      rowInfo.text.includes('10 references'),
    `row description was ${JSON.stringify(rowInfo.text)}`,
  )

  await captureDpr2(context, driver, 'picker-muse-image-2')

  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(ROW_SELECTOR)})
    if (row === null) return false
    row.click()
    return true
  })()`)

  assert(clicked, 'could not select muse-image-2')
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )

  const controls = await driver.evaluate(`(() => {
    const bar = document.querySelector('[data-image-prompt-bar]')
    if (bar === null) return null
    const button = (prefix) => {
      return [...bar.querySelectorAll('button')].some((node) => {
        return (node.getAttribute('aria-label') ?? '').startsWith(prefix)
      })
    }
    return {
      resolution: [...bar.querySelectorAll('button')].find((node) => {
        return (node.getAttribute('aria-label') ?? '').startsWith('Resolution:')
      })?.getAttribute('aria-label') ?? null,
      hasQuality: button('Quality:'),
      hasBackground: button('Background:'),
      hasSeed: bar.querySelector('[data-prompt-chip="seed"]') !== null,
      hasAspect: button('Aspect:'),
    }
  })()`)

  assert(controls !== null, 'the image prompt bar is missing')
  assert(
    controls.resolution === 'Resolution: 1K',
    `the Resolution control should default to 1K, read ${JSON.stringify(controls.resolution)}`,
  )
  assert(!controls.hasQuality, 'the Quality control should be hidden')
  assert(!controls.hasBackground, 'the Background control should be hidden')
  assert(!controls.hasSeed, 'the Seed control should be hidden')
  assert(controls.hasAspect, 'the Aspect control should be visible')

  await assertAspectPopover(driver)
  await closeImagePopover(driver, 'Aspect:', 'Aspect')

  const topInfo = await assertResolutionPopover(driver)
  await captureDpr2(context, driver, 'muse-image-2-resolutions', '$0.01')

  const endInfo = await driver.evaluate(resolutionPopoverScript('end'))

  assertResolutionLayout({
    info: endInfo,
    visible: END_PROOF_RESOLUTIONS,
    label: 'muse resolutions end',
    isEnd: true,
  })
  const reachedLabels = new Set(
    [topInfo, endInfo].flatMap((info) => {
      return info.options
        .filter((option) => {
          return option.isInPopover && option.isInViewport
        })
        .map((option) => {
          return option.label
        })
    }),
  )

  assert(
    RESOLUTIONS.every((resolution) => {
      return reachedLabels.has(resolution)
    }),
    `not every resolution was reachable ${JSON.stringify([...reachedLabels])}`,
  )
  await captureDpr2(context, driver, 'muse-image-2-resolutions-end', '$0.01')
  await closeImagePopover(driver, 'Resolution:', 'Resolution')

  await waitForPrice(driver, '$0.01', 'muse n=1')

  for (let index = 0; index < 3; index += 1) {
    await clickButtonLabel(driver, 'Increase image count')
  }

  await driver.waitFor(
    `document.querySelector('[data-demo-image-count]')?.getAttribute('data-demo-image-count') === '4'`,
    WAIT_MS,
    'the image count to reach 4',
  )
  await waitForPrice(driver, '$0.04', 'muse n=4')

  for (let index = 0; index < 6; index += 1) {
    await clickButtonLabel(driver, 'Increase image count')
  }

  await driver.waitFor(
    `document.querySelector('[data-demo-image-count]')?.getAttribute('data-demo-image-count') === '10'`,
    WAIT_MS,
    'the image count to reach 10',
  )
  await waitForPrice(driver, '$0.10', 'muse n=10')

  const countInfo = await driver.evaluate(`(() => {
    const chip = document.querySelector('[data-demo-image-count]')
    if (chip === null) return null
    const increase = chip.querySelector('button[aria-label="Increase image count"]')
    return {
      text: chip.innerText.trim(),
      increaseDisabled: increase?.disabled === true,
      title: increase?.getAttribute('title') ?? null,
    }
  })()`)

  assert(countInfo !== null, 'the image count control is missing')
  assert(
    countInfo.text.includes('10/10') && countInfo.increaseDisabled,
    `the count control did not stop at its bound ${JSON.stringify(countInfo)}`,
  )
  assert(
    countInfo.title === 'At most 10 images',
    `the count control title was ${JSON.stringify(countInfo.title)}`,
  )

  await captureDpr2(context, driver, 'muse-image-count-10')

  for (let index = 0; index < 9; index += 1) {
    await clickButtonLabel(driver, 'Decrease image count')
  }

  await waitForPrice(driver, '$0.01', 'muse n=1 again')
}

export const museImageCases = [
  {
    name: 'models/picker-muse-image-2',
    run: runCase,
    needsSeed: false,
    fresh: true,
  },
]
