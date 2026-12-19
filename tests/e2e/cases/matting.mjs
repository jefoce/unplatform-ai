import path from 'node:path'

import { captureDpr2, gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

function alphaStatsScript() {
  return `(async () => {
    const image = document.querySelector('[data-matting-preview] img')
    if (image === null || !image.complete || image.naturalWidth === 0) return null
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let total = 0
    let partial = 0
    for (let index = 3; index < data.length; index += 4) {
      const value = data[index]
      total += value
      if (value > 0 && value < 255) partial += 1
    }
    return { total, partial, src: image.src }
  })()`
}

function clickHardEdgeScript() {
  return `(() => {
    const node = [...document.querySelectorAll('[data-matting-popover] [role="radio"]')].find((entry) => entry.innerText.includes('Hard edge'))
    if (node === undefined) return false
    node.click()
    return true
  })()`
}

function parentHeaders(server) {
  return {
    'x-unplatform-ai-parent': server.parentSecret,
  }
}

async function exportStatus(context, record, output, target) {
  const { server } = context

  const grant = await fetch(`${server.baseUrl}/api/system/export-path`, {
    method: 'POST',
    headers: {
      cookie: `upai_session=${server.token}`,
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
      ...parentHeaders(server),
    },
    body: JSON.stringify({ path: target }),
  })

  if (!grant.ok) {
    throw new Error(`Export grant failed with ${String(grant.status)}`)
  }

  const response = await fetch(
    `${server.baseUrl}/api/images/${record.id}/outputs/${output.id}/export`,
    {
      method: 'POST',
      headers: {
        cookie: `upai_session=${server.token}`,
        'content-type': 'application/json',
        'sec-fetch-site': 'same-origin',
        ...parentHeaders(server),
      },
      body: JSON.stringify({ path: target }),
    },
  )

  return { status: response.status, text: await response.text() }
}

async function mattingCase(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e matting ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = tileOf(output.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tile)})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')

    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

    await driver.waitFor(
      `window.__e2e.exists('[data-tools-menu] [data-tools-entry="matting"]:not([disabled])')`,
      WAIT_MS,
      'the background remover entry',
    )
    await driver.click('[data-tools-menu] [data-tools-entry="matting"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-matting-popover]')`,
      WAIT_MS,
      'the background remover panel',
    )

    await driver.click('[data-matting-popover] [data-matting-run]')
    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-matting-preview] img')
        return image !== null && image.complete && image.naturalWidth > 0
      })()`,
      WAIT_MS,
      'the loaded transparent preview',
    )

    await driver.waitFor(
      `(() => {
        const badge = document.querySelector(${JSON.stringify(`${tile} [data-edit-badge]`)})
        return badge !== null && badge.innerText.trim() === '2'
      })()`,
      WAIT_MS,
      'the two-version badge',
    )

    console.log(`# screenshot ${await driver.captureScreenshot('A3')}`)
    await captureDpr2({
      driver,
      width,
      height,
      name: `tool-matting-result-${String(width)}`,
    })

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${tile} [data-alpha-checker]`)})`,
      WAIT_MS,
      'the checkerboard behind the cover thumb',
    )

    const stack = await server.api(`/api/edits/${record.id}`)
    const cover = stack.versions.find((entry) => {
      return entry.id === stack.coverId
    })

    if (cover === undefined || !cover.hasAlpha) {
      throw new Error(`The stack cover has no alpha: ${JSON.stringify(cover)}`)
    }

    const imageRecord = await server.api(`/api/images/${record.id}`)

    if (imageRecord.edits?.hasAlpha !== true) {
      throw new Error(`The record summary has no alpha: ${JSON.stringify(imageRecord.edits)}`)
    }

    const soft = await driver.evaluate(alphaStatsScript())

    if (soft === null || soft.partial === 0) {
      throw new Error(`The soft preview has no partial alpha: ${JSON.stringify(soft)}`)
    }

    const toggled = await driver.evaluate(clickHardEdgeScript())

    if (!toggled) {
      throw new Error('The Hard edge toggle is missing')
    }

    await driver.waitFor(
      `${alphaStatsScript()}.then((stats) => stats !== null && stats.src !== ${JSON.stringify(soft.src)} && stats.partial === 0)`,
      WAIT_MS,
      'the hard edge preview',
    )

    const hard = await driver.evaluate(alphaStatsScript())

    if (hard === null || hard.partial !== 0) {
      throw new Error(`The hard preview still has partial alpha: ${JSON.stringify(hard)}`)
    }

    const jpeg = path.join(server.storageRoot, 'matting-export.jpg')
    const jpegResult = await exportStatus(context, record, output, jpeg)

    if (jpegResult.status !== 400 || !jpegResult.text.includes('transparency')) {
      throw new Error(`JPEG export was ${String(jpegResult.status)} ${jpegResult.text}`)
    }

    const png = path.join(server.storageRoot, 'matting-export.png')
    const pngResult = await exportStatus(context, record, output, png)

    if (pngResult.status !== 201) {
      throw new Error(`PNG export was ${String(pngResult.status)} ${pngResult.text}`)
    }

    console.log(
      `matting ${String(width)}: badge 2, alpha ${String(soft.partial)} partial, hard binary, JPEG refused, PNG saved`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

function maskSeedScript() {
  return `(() => {
    const editor = document.querySelector('[data-mask-editor]')
    const bar = document.querySelector('[data-mask-bar]')
    const canvas = document.querySelector('[data-mask-canvas] canvas[aria-label="Mask canvas"]')
    if (editor === null || bar === null || canvas === null) return null
    const context = canvas.getContext('2d')
    if (context === null) return null
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let painted = 0
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 0) painted += 1
    }
    return {
      ready: bar.dataset.maskReady ?? '',
      areas: document.querySelectorAll('[data-mask-area-layer] [data-area-id]').length,
      painted,
      signature: document.querySelector('[data-mask-canvas]')?.dataset.maskSignature ?? '',
    }
  })()`
}

async function mattingMaskSeedCase(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e matting mask seed ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = tileOf(output.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tile)})`,
      WAIT_MS,
      'the seeded image tile',
    )
    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
    await driver.waitFor(
      `window.__e2e.exists('[data-tools-menu] [data-tools-entry="matting"]:not([disabled])')`,
      WAIT_MS,
      'the background remover entry',
    )
    await driver.click('[data-tools-menu] [data-tools-entry="matting"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-matting-popover]')`,
      WAIT_MS,
      'the background remover panel',
    )
    await driver.click('[data-matting-popover] [data-matting-run]')
    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-matting-preview] img')
        return image !== null && image.complete && image.naturalWidth > 0
      })()`,
      WAIT_MS,
      'the loaded transparent preview',
    )
    await driver.waitFor(
      `window.__e2e.exists('[data-matting-popover] button') &&
        window.__e2e.all('[data-matting-popover] button').some((node) => node.innerText.trim() === 'Refine')`,
      WAIT_MS,
      'the Refine action on the matting result',
    )
    await driver.clickText('Refine')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-editor] [data-mask-bar][data-mask-ready="true"]')`,
      WAIT_MS,
      'the ready mask editor',
    )
    await driver.waitFor(
      `document.querySelector('[data-mask-canvas]')?.dataset.maskSignature !== 'empty' &&
        document.querySelector('[data-mask-canvas]')?.dataset.maskSignature !== undefined`,
      WAIT_MS,
      'the loaded mask canvas',
    )
    const stats = await driver.evaluate(maskSeedScript())

    if (stats === null) {
      throw new Error('The mask editor canvas is missing')
    }

    await driver.setViewport(width, height, 2)
    console.log(`# screenshot ${await driver.captureScreenshot('R49-B-mask-seed')}`)
    await driver.setViewport(width, height, 1)

    if (stats.areas !== 0 || stats.painted !== 0) {
      throw new Error(`Mask editor seeded from the matting result: ${JSON.stringify(stats)}`)
    }

    console.log(
      `matting mask seed ${String(width)}: areas ${String(stats.areas)}, painted ${String(stats.painted)}`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const mattingCases = [
  {
    name: 'tools/matting',
    run: mattingCase,
  },
  {
    name: 'tools/matting-mask-seed',
    run: mattingMaskSeedCase,
  },
]
