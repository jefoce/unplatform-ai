import { clickGenerate, gotoTab, openApp, pickerTab, replacePrompt, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

import { closeMaskEditor, deleteRecord, openMaskOnGeneration, realDragTo } from './mask-mode.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const READ_ATTEMPTS = 3
const READ_RETRY_MS = 250
const SET_AREA_ATTEMPTS = 4
const SET_AREA_SETTLE_MS = 400

function isTransientFetchError(error) {
  return error instanceof Error && error.message === 'fetch failed'
}

/**
 * Reads the image page, retrying a transient socket failure under shard load.
 * A real HTTP error is thrown at once.
 */
async function readImagePage(server) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await server.api('/api/images?limit=50')
    } catch (error) {
      if (!isTransientFetchError(error) || attempt >= READ_ATTEMPTS) {
        throw error
      }

      await sleep(READ_RETRY_MS)
    }
  }
}

async function knownMaskedIds(server) {
  const page = await readImagePage(server)

  return new Set(
    (page.items ?? []).flatMap((entry) => {
      if (entry.status !== 'completed' || entry.input?.maskDoc === undefined) {
        return []
      }

      return [entry.id]
    }),
  )
}

async function waitForMaskedRecord(server, known) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await readImagePage(server)
    const record = (page.items ?? []).find((entry) => {
      return (
        entry.status === 'completed' &&
        entry.input?.maskDoc !== undefined &&
        !known.has(entry.id) &&
        (entry.outputs ?? []).some((output) => {
          return output.status === 'saved'
        })
      )
    })

    if (record !== undefined) {
      return record
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 500)
    })
  }

  throw new Error('No completed masked run with a stored mask doc')
}

async function readVisiblePrompt(driver) {
  return driver.evaluate(`(() => {
    const nodes = Array.from(document.querySelectorAll('[aria-label="Prompt"]'))
    const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    return element?.innerText ?? ''
  })()`)
}

async function promptContains(driver, text) {
  return (await readVisiblePrompt(driver)).includes(text)
}

/**
 * Replaces the body of the first area line, so the record keeps custom text.
 * The applied mask refresh can land after the first edit, so re-read and re-apply
 * until the custom body sticks.
 */
async function setAreaPromptText(driver, text) {
  await driver.waitFor(
    `(() => {
      const nodes = Array.from(document.querySelectorAll('[aria-label="Prompt"]'))
      const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
      return /Area \\d+ \\(/.test(element?.innerText ?? '')
    })()`,
    WAIT_MS,
    'the mask area line',
  )

  for (let attempt = 1; attempt <= SET_AREA_ATTEMPTS; attempt += 1) {
    const current = await readVisiblePrompt(driver)

    if (current.includes(`: ${text}`)) {
      return
    }

    const next = current.replace(/(Area \d+ \([^)]*\): )[^\n]*/, `$1${text}`)

    if (next === current) {
      await sleep(SET_AREA_SETTLE_MS)
      continue
    }

    try {
      await replacePrompt(driver, next)
    } catch (error) {
      if (attempt >= SET_AREA_ATTEMPTS) {
        throw error
      }

      await sleep(SET_AREA_SETTLE_MS)
      continue
    }

    if ((await readVisiblePrompt(driver)).includes(`: ${text}`)) {
      return
    }

    await sleep(SET_AREA_SETTLE_MS)
  }

  throw new Error(
    `The mask area text never stuck: ${JSON.stringify(await readVisiblePrompt(driver))}`,
  )
}

async function maskReuseCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask reuse')

  try {
    await openMaskOnGeneration(context, 'reuse the masked layers')
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
      15_000,
      'a picker tile for the layer ref',
    )

    await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the layer reference',
    )

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    // The prompt bar stores the applied masks after the editor closes, once the
    // mask files POST returns. Edit the area line only after that refresh lands.
    await driver.waitForIdle()

    await setAreaPromptText(driver, 'keep the face')

    const known = await knownMaskedIds(server)
    await clickGenerate(driver)
    const masked = await waitForMaskedRecord(server, known)

    if (masked.input?.maskMode === undefined) {
      throw new Error(`The masked record has no mask mode: ${JSON.stringify(masked.input)}`)
    }

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    const tile = `[data-demo-record="${masked.id}"]`
    await driver.waitFor(
      `(() => { const node = document.querySelector(${JSON.stringify(tile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
      WAIT_MS,
      'the saved masked image tile',
    )
    await driver.click(tile)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
    await driver.clickText('Reuse')

    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      15_000,
      'the mask card after reuse',
    )
    // Reuse closes the viewer, so only the close wait remains.
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the image viewer to close',
    )

    if (!(await promptContains(driver, 'keep the face'))) {
      throw new Error('Reuse dropped the area prompt text')
    }

    const linkedRefs = await driver.evaluate(
      `window.__e2e.all('[data-mask-linked-refs] img').length`,
    )

    if (linkedRefs !== 1) {
      throw new Error(`Reuse restored ${String(linkedRefs)} area refs, wanted 1`)
    }

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor after reuse',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      WAIT_MS,
      'the reused layer and its ref',
    )

    const layerCount = await driver.evaluate(`window.__e2e.all('[data-mask-layer-row]').length`)

    if (layerCount !== 1) {
      throw new Error(`Reuse restored ${String(layerCount)} mask layers, wanted 1`)
    }

    await closeMaskEditor(driver)

    console.log(`mask reuse ${String(context.width)}: mask mode, layers, refs and prompt restored`)
  } finally {
    await deleteRecord(server, record.id)
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function clickMaskTile(driver, index) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[data-mask-picker] [data-picker-tile] button[aria-pressed]')[${String(index)}]
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No mask picker tile at index ${String(index)}`)
  }
}

async function addTwoAreaRefs(driver) {
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('[data-mask-picker] [data-picker-tile]').length >= 4`,
    15_000,
    'four mask picker tiles',
  )

  await clickMaskTile(driver, 2)
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === 1`,
    15_000,
    'the first area ref',
  )

  await realDragTo(
    driver,
    '[data-mask-picker] [data-picker-tile]',
    '[data-mask-image-box]',
    0.66,
    0.66,
    { sourceIndex: 3 },
  )
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === 2`,
    15_000,
    'the second area ref',
  )
}

async function waitForTwoRefRecord(server, known) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await server.api('/api/images?limit=20')
    const record = (page.items ?? []).find((entry) => {
      if (entry.status !== 'completed' || known.has(entry.id)) {
        return false
      }

      const refs = (entry.input?.maskDoc?.areas ?? []).filter((area) => {
        return area.refId !== null && area.refId !== undefined
      })

      return refs.length === 2
    })

    if (record !== undefined) {
      return record
    }

    await sleep(500)
  }

  throw new Error('No completed run with 2 area ref boxes')
}

async function reuseMaskedRecord(context, masked) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')

  const tile = `[data-demo-record="${masked.id}"]`

  await driver.waitFor(
    `(() => { const node = document.querySelector(${JSON.stringify(tile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
    WAIT_MS,
    'the saved masked image tile',
  )
  await driver.click(tile)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await driver.clickText('Reuse')
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    15_000,
    'the mask card after reuse',
  )
  // Reuse closes the viewer, so only the close wait remains.
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the image viewer to close',
  )
}

async function readRefBoxes(driver) {
  const measured = await driver.evaluate(`(() => {
    const image = document.querySelector('[data-mask-image-box]')
    if (image === null) return null
    const frame = image.getBoundingClientRect()
    return {
      frameWidth: frame.width,
      frameHeight: frame.height,
      boxes: window.__e2e.all('[data-mask-area-rect]').map((node) => {
        const r = node.getBoundingClientRect()
        return {
          x: (r.left - frame.left) / frame.width,
          y: (r.top - frame.top) / frame.height,
          w: r.width / frame.width,
          h: r.height / frame.height,
          widthPx: r.width,
          handles: node.querySelectorAll('[data-handle]').length,
        }
      }),
    }
  })()`)

  if (measured === null) {
    throw new Error('The mask stage is missing')
  }

  return measured
}

function assertRefBoxes(measured, docRects) {
  if (measured.boxes.length !== docRects.length) {
    throw new Error(
      `The editor shows ${String(measured.boxes.length)} boxes, wanted ${String(docRects.length)}`,
    )
  }

  const toleranceX = 1 / measured.frameWidth
  const toleranceY = 1 / measured.frameHeight

  for (const [index, box] of measured.boxes.entries()) {
    const rect = docRects[index]

    if (box.handles !== 8) {
      throw new Error(`Box ${String(index + 1)} shows ${String(box.handles)} handles, wanted 8`)
    }

    if (rect === null) {
      throw new Error(`The stored area ${String(index + 1)} has no placement`)
    }

    const isOff =
      Math.abs(box.x - rect.x) > toleranceX ||
      Math.abs(box.y - rect.y) > toleranceY ||
      Math.abs(box.w - rect.w) > toleranceX ||
      Math.abs(box.h - rect.h) > toleranceY

    if (isOff) {
      throw new Error(
        `Box ${String(index + 1)} sits at ${JSON.stringify(box)}, not ${JSON.stringify(rect)}`,
      )
    }
  }
}

async function growLastBox(driver) {
  const beforeWidth = await driver.evaluate(`(() => {
    const boxes = window.__e2e.all('[data-mask-area-rect]')
    const box = boxes[boxes.length - 1]
    return box?.getBoundingClientRect().width ?? 0
  })()`)

  const point = await driver.evaluate(`(() => {
    const boxes = window.__e2e.all('[data-mask-area-rect]')
    const box = boxes[boxes.length - 1]
    const handle = box?.querySelector('[data-handle="se"]')
    if (box === undefined || handle === null || handle === undefined) return null
    const r = handle.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })()`)

  if (point === null) {
    throw new Error('No resize handle on the last box')
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: point.x,
    y: point.y,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 8; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: point.x + step * 10,
      y: point.y + step * 8,
      button: 'left',
      buttons: 1,
    })
    await sleep(16)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x + 80,
    y: point.y + 64,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  await driver.waitFor(
    `(() => {
      const boxes = window.__e2e.all('[data-mask-area-rect]')
      const box = boxes[boxes.length - 1]
      return box !== undefined && box.getBoundingClientRect().width > ${String(beforeWidth + 30)}
    })()`,
    5_000,
    'the resized layer box to grow',
  )

  return beforeWidth
}

async function maskRefBoxCase(context) {
  const { driver, server, width, height } = context
  const seeded = []
  let masked = null

  for (let index = 0; index < 4; index += 1) {
    seeded.push(await seedImage(server, `e2e mask ref boxes ${String(index)}`))
  }

  try {
    await openMaskOnGeneration(context, 'restore two ref boxes')
    await addTwoAreaRefs(driver)

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    const known = await knownMaskedIds(server)
    await clickGenerate(driver)
    masked = await waitForTwoRefRecord(server, known)

    const docRects = masked.input.maskDoc.areas.map((area) => {
      return area.rect
    })

    await reuseMaskedRecord(context, masked)
    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor after reuse',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 2`,
      WAIT_MS,
      'the two reused ref boxes',
    )

    const measured = await readRefBoxes(driver)
    assertRefBoxes(measured, docRects)

    await driver.setViewport(width, height, 2)
    await driver.waitFor(`window.devicePixelRatio === 2`, 10_000, 'the DPR 2 viewport')
    const shot = await driver.captureScreenshot(`mask-ref-boxes-${String(width)}`)
    console.log(`# screenshot ${shot}`)
    await driver.setViewport(width, height)

    const firstWidth = measured.boxes[measured.boxes.length - 1].widthPx
    await growLastBox(driver)

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after the resize',
    )

    // The prompt bar stores the applied masks after the editor closes, once the
    // mask files POST returns. Reopen only after that save has landed.
    await driver.waitForIdle()

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor after the resize',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 2`,
      WAIT_MS,
      'the resized ref boxes',
    )

    const resized = await readRefBoxes(driver)
    const lastAfter = resized.boxes[resized.boxes.length - 1]

    if (lastAfter.widthPx <= firstWidth + 30) {
      throw new Error(
        `The resized box did not keep its size: ${String(firstWidth)} to ${String(lastAfter.widthPx)}`,
      )
    }

    await closeMaskEditor(driver)
    console.log(`mask ref boxes ${String(width)}: 2 refs restored as boxes, resize kept`)
  } finally {
    for (const record of seeded) {
      await deleteRecord(server, record.id)
    }

    if (masked !== null) {
      await deleteRecord(server, masked.id)
    }
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/history/**',
  'src/features/image-generator/**',
]

export const maskReuseCases = [
  {
    name: 'mask-reuse/restores-mask-mode',
    run: maskReuseCase,
  },
  {
    name: 'mask-reuse/restores-ref-boxes',
    run: maskRefBoxCase,
  },
]
