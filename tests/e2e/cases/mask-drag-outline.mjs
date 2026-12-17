import { pickerTab } from '../lib/dom.mjs'
import {
  frameFailure,
  formatFrameReport,
  measureVsync,
  startFrameSampler,
  stopFrameSampler,
} from '../lib/perf-vsync.mjs'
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
      const handleNode = box?.querySelector('[data-mask-area-number]')
      if (image === null || box === null || handleNode === null || handleNode === undefined) return null
      const frame = image.getBoundingClientRect()
      const area = box.getBoundingClientRect()
      const handle = handleNode.getBoundingClientRect()
      return {
        handleX: handle.left + handle.width / 2,
        handleY: handle.top + handle.height / 2,
        frameWidth: frame.width,
        frameHeight: frame.height,
        area: { left: area.left, top: area.top },
        box: {
          x: (area.left - frame.left) / frame.width,
          y: (area.top - frame.top) / frame.height,
          w: area.width / frame.width,
          h: area.height / frame.height,
        },
      }
    })()`)

    if (anchor === null) {
      throw new Error('No area move handle to drag')
    }

    const vsync = await measureVsync(driver)
    await startFrameSampler(driver)
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: anchor.handleX,
      y: anchor.handleY,
    })
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: anchor.handleX,
      y: anchor.handleY,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    })
    await sleep(60)
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: anchor.handleX + 20,
      y: anchor.handleY + 10,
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
        x: anchor.handleX + 20 + step * 2,
        y: anchor.handleY + 10,
        button: 'left',
        buttons: 1,
      })
      await sleep(16)
    }

    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: anchor.handleX + 120,
      y: anchor.handleY + 10,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    })
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-drag-outline]')`,
      5_000,
      'the drag outline to clear on release',
    )

    const moved = await driver.evaluate(`(() => {
      const box = document.querySelector('[data-mask-area-rect]')
      if (box === null) return null
      const rect = box.getBoundingClientRect()
      return { left: rect.left, top: rect.top }
    })()`)

    if (moved === null) {
      throw new Error('The area disappeared after the drag')
    }

    const moveX = moved.left - anchor.area.left
    const moveY = moved.top - anchor.area.top

    if (Math.abs(moveX - 120) > 2 || Math.abs(moveY - 10) > 2) {
      throw new Error(`The area moved by ${moveX.toFixed(1)},${moveY.toFixed(1)} px`)
    }

    const sample = await stopFrameSampler(driver)

    if (sample === null) {
      throw new Error('The drag sampler recorded no frames')
    }

    const steady = sample.frames.slice(2)
    const failure = frameFailure({ frames: steady, vsync, longTasks: sample.longTasks })

    if (failure !== null) {
      throw new Error(failure)
    }

    await closeMaskEditor(driver)
    console.log(
      `mask drag outline ${String(context.width)}: bounds ${JSON.stringify(anchor.box)}, ${formatFrameReport('drag', { frames: steady, vsync, longTasks: sample.longTasks })}`,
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
