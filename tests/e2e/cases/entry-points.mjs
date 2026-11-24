import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000

const IMAGE_TOOLS = [
  'Upscale',
  'Remove background',
  'Clean up',
  'Restore',
  'Blur background',
  'Mask',
]

const VIDEO_TOOLS = ['Upscale', 'Remove background', 'Smooth motion']

function tileOf(id) {
  return `#history-item-${id}`
}

async function openMenu(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
}

async function menuLabels(driver) {
  return driver.evaluate(
    `window.__e2e.all('[data-tools-menu] [role="menuitem"]').map((node) => {
      return node.innerText.trim()
    })`,
  )
}

async function choose(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${label} menu item is not usable`)
  }
}

function sameLabels(actual, expected) {
  return actual.join(',') === expected.join(',')
}

async function imageEntryPoints(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e entry points ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(output.id))})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tileOf(output.id)} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')

    await openMenu(driver)

    const labels = await menuLabels(driver)

    if (!sameLabels(labels, IMAGE_TOOLS)) {
      throw new Error(`Image Tools menu is ${labels.join(',')}`)
    }

    await choose(driver, 'Restore')
    await driver.waitFor(
      `window.__e2e.exists('[data-restore-panel]')`,
      WAIT_MS,
      'the Restore panel',
    )

    await driver.pressKey('Escape')
    await openMenu(driver)
    await choose(driver, 'Blur background')
    await driver.waitFor(`window.__e2e.exists('[data-blur-panel]')`, WAIT_MS, 'the Blur panel')
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function videoEntryPoints(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e entry points ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
      WAIT_MS,
      'the seeded video tile',
    )

    await driver.click(`${tileOf(record.id)} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Tools"]')`,
      WAIT_MS,
      'the video Tools pill',
    )

    await openMenu(driver)

    const labels = await menuLabels(driver)

    if (!sameLabels(labels, VIDEO_TOOLS)) {
      throw new Error(`Video Tools menu is ${labels.join(',')}`)
    }

    await choose(driver, 'Smooth motion')
    await driver.waitFor(
      `window.__e2e.exists('[data-smooth-panel]')`,
      WAIT_MS,
      'the Smooth motion panel',
    )
  } finally {
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const entryPointCases = [
  {
    name: 'tools/entry-points',
    run: imageEntryPoints,
  },
  {
    name: 'tools/entry-points-video',
    run: videoEntryPoints,
  },
]
