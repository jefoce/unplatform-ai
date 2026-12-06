import { pickerTab } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

import { closeMaskEditor, deleteRecord, openMaskOnGeneration } from './mask-mode.mjs'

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

async function startFrameSampler(driver) {
  await driver.evaluate(`(() => {
    window.__e2eDragFrames = []
    window.__e2eDragSampling = true
    let last = performance.now()
    const tick = (now) => {
      if (window.__e2eDragSampling !== true) return
      window.__e2eDragFrames.push(now - last)
      last = now
      requestAnimationFrame(tick)
    }
    requestAnimationFrame((now) => {
      last = now
      tick(now)
    })
    return true
  })()`)
}

async function stopFrameSampler(driver) {
  return driver.evaluate(`(() => {
    window.__e2eDragSampling = false
    return window.__e2eDragFrames
  })()`)
}

function p95(values) {
  if (values.length === 0) {
    return Number.POSITIVE_INFINITY
  }

  const sorted = [...values].sort((left, right) => {
    return left - right
  })
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))

  return sorted[index]
}

async function maskDragOutlineCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask drag outline')

  try {
    await openMaskOnGeneration(context, 'preview the mask while dragging')

    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-picker] [data-picker-tile] button[aria-pressed]').length >= 1`,
      15_000,
      'a mask picker ref tile',
    )

    await clickMaskTile(driver, 0)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1`,
      15_000,
      'the layer box',
    )

    const anchor = await driver.evaluate(`(() => {
      const image = document.querySelector('[data-mask-image-box]')
      const box = document.querySelector('[data-mask-area-rect]')
      const badge = box?.querySelector('[aria-label^="Area "]')
      if (image === null || box === null || badge === null || badge === undefined) return null
      const frame = image.getBoundingClientRect()
      const area = box.getBoundingClientRect()
      const handle = badge.getBoundingClientRect()
      return {
        badgeX: handle.left + handle.width / 2,
        badgeY: handle.top + handle.height / 2,
        frameWidth: frame.width,
        frameHeight: frame.height,
        box: {
          x: (area.left - frame.left) / frame.width,
          y: (area.top - frame.top) / frame.height,
          w: area.width / frame.width,
          h: area.height / frame.height,
        },
      }
    })()`)

    if (anchor === null) {
      throw new Error('No layer badge to drag')
    }

    await startFrameSampler(driver)
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: anchor.badgeX,
      y: anchor.badgeY,
    })
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: anchor.badgeX,
      y: anchor.badgeY,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    })
    await sleep(60)
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: anchor.badgeX + 20,
      y: anchor.badgeY + 10,
      button: 'left',
      buttons: 1,
    })
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-drag-outline]')`,
      5_000,
      'the drag outline',
    )

    const outline = await driver.evaluate(`(() => {
      const node = document.querySelector('[data-mask-drag-outline]')
      const image = document.querySelector('[data-mask-image-box]')
      if (node === null || image === null) return null
      const r = node.getBoundingClientRect()
      const f = image.getBoundingClientRect()
      return {
        x: (r.left - f.left) / f.width,
        y: (r.top - f.top) / f.height,
        w: r.width / f.width,
        h: r.height / f.height,
      }
    })()`)

    if (outline === null) {
      throw new Error('The drag outline is missing')
    }

    const toleranceX = 1 / anchor.frameWidth
    const toleranceY = 1 / anchor.frameHeight
    const isOff =
      Math.abs(outline.x - anchor.box.x) > toleranceX ||
      Math.abs(outline.y - anchor.box.y) > toleranceY ||
      Math.abs(outline.w - anchor.box.w) > toleranceX ||
      Math.abs(outline.h - anchor.box.h) > toleranceY

    if (isOff) {
      throw new Error(
        `The drag outline sits at ${JSON.stringify(outline)}, wanted ${JSON.stringify(anchor.box)}`,
      )
    }

    for (let step = 1; step <= 50; step += 1) {
      await driver.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: anchor.badgeX + 20 + step * 2,
        y: anchor.badgeY + 10,
        button: 'left',
        buttons: 1,
      })
      await sleep(16)
    }

    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: anchor.badgeX + 120,
      y: anchor.badgeY + 10,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    })
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-drag-outline]')`,
      5_000,
      'the drag outline to clear on release',
    )

    const frames = await stopFrameSampler(driver)
    const steady = frames.slice(2)
    const slowest = p95(steady)

    if (slowest >= 16) {
      throw new Error(
        `The drag p95 frame time is ${slowest.toFixed(2)} ms over ${String(steady.length)} frames`,
      )
    }

    await closeMaskEditor(driver)
    console.log(
      `mask drag outline ${String(context.width)}: bounds ${JSON.stringify(anchor.box)}, p95 ${slowest.toFixed(2)} ms`,
    )
  } finally {
    await deleteRecord(server, record.id)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const maskDragOutlineCases = [
  {
    name: 'mask-reuse/drag-outline',
    run: maskDragOutlineCase,
    solo: true,
  },
]
