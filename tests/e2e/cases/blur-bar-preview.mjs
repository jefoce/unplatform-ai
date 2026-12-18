import path from 'node:path'

import {
  gotoTab,
  openApp,
  pickerTab,
  setDpr,
  setView,
  waitForLabel,
  waitPicker,
} from '../lib/dom.mjs'
import {
  readBlurPreviewRenders,
  resetBlurPreviewRenders,
  seedCoverVersion,
  seedImage,
} from '../lib/server.mjs'

const WAIT_MS = 60_000
const HOVER_WAIT_MS = 1_000
const DRAG_MS = 1_000
const DRAG_STEP_MS = 40
const THROTTLE_MS = 60
const FRAME_BUDGET_MS = 50
const PAINT_BUDGET_MS = 17
const DRAG_START_PROGRESS = 0.05
const TEXTURED_FIXTURE = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'engines',
  'gray.jpg',
)

async function clickVisible(driver, selector) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `a visible ${selector}`,
  )
}

async function openToolPicker(driver) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the Tools group')
}

async function pickGenerationSource(driver, title) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await waitForLabel(driver, `Use ${title} generation`, WAIT_MS)
  await driver.clickLabel(`Use ${title} generation`)
}

async function pickBarTool(driver, toolKind) {
  await openToolPicker(driver)
  await clickVisible(driver, `[data-tool-picker-row="${toolKind}"]`)
  await driver.waitFor(
    `!window.__e2e.exists('[data-tool-picker-row]')`,
    WAIT_MS,
    'the tool picker to close',
  )
}

async function startRequestLog(driver) {
  await driver.evaluate(`(() => {
    window.__blurBarRequests = []
    if (window.__blurBarFetchWrapped === true) return
    window.__blurBarFetchWrapped = true
    const original = window.fetch
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      if (!url.includes('/api/tools/blur-preview')) {
        return original(input, init)
      }
      try {
        window.__blurBarRequests.push(JSON.parse(init?.body ?? '{}'))
      } catch (error) {
        window.__blurBarRequests.push({ error: String(error) })
      }
      const drag = window.__blurDrag
      const isDragRequest = drag !== undefined && drag.firstMoveAt !== null
      if (isDragRequest && drag.requestAt === null) {
        drag.requestAt = performance.now()
      }
      const pending = original(input, init)
      if (!isDragRequest) {
        return pending
      }
      return pending.then((response) => {
        const readText = response.text.bind(response)
        response.text = async () => {
          const text = await readText()
          if (window.__blurDrag.firstFrameAt === null) {
            window.__blurDrag.responseAt = performance.now()
          }
          return text
        }
        return response
      })
    }
  })()`)
}

async function readRequests(driver) {
  return driver.evaluate(`window.__blurBarRequests ?? []`)
}

async function resetRequests(driver) {
  await driver.evaluate(`(() => { window.__blurBarRequests = [] })()`)
}

async function previewHash(driver) {
  return driver.evaluate(`(() => {
    const image = document.querySelector('[data-blur-bar-preview-image]')
    if (image === null) return null
    const value = image.getAttribute('src') ?? ''
    let hash = 5381
    for (let index = 0; index < value.length; index += 1) {
      hash = ((hash << 5) + hash + value.charCodeAt(index)) | 0
    }
    return String(hash)
  })()`)
}

async function waitForPreview(driver, timeoutMs = WAIT_MS) {
  await driver.waitFor(
    `window.__e2e.exists('[data-blur-bar-preview] [data-blur-bar-preview-image]')`,
    timeoutMs,
    'the Blur bar preview',
  )
}

/**
 * The preview shows while the options popover is open, so a click opens it.
 */
async function openBlurOptions(driver) {
  await driver.mouseClick('[data-image-prompt-bar] [aria-label^="Blur "]')
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Watches the bar image and the first pointer move, so the request, the
 * response and the first painted frame can be timed in page time.
 */
async function installDragProbe(driver) {
  await driver.evaluate(`(() => {
    const image = document.querySelector('[data-blur-bar-preview-image]')
    window.__blurDrag = {
      firstMoveAt: null,
      requestAt: null,
      responseAt: null,
      decodeAt: null,
      firstFrameAt: null,
    }
    document.addEventListener('pointermove', () => {
      if (window.__blurDrag.firstMoveAt === null) {
        window.__blurDrag.firstMoveAt = performance.now()
      }
    }, true)
    let isScheduled = false
    const observer = new MutationObserver(() => {
      if (isScheduled || window.__blurDrag.firstFrameAt !== null) return
      isScheduled = true
      // The paint only starts once the new image is decoded, so time from there.
      const paint = () => {
        window.__blurDrag.decodeAt = performance.now()
        requestAnimationFrame((at) => {
          if (window.__blurDrag.firstFrameAt !== null) return
          window.__blurDrag.firstFrameAt = at
          observer.disconnect()
        })
      }
      image.decode().then(paint, paint)
    })
    observer.observe(image, { attributes: true, attributeFilter: ['src'] })
  })()`)
}

async function readDragProbe(driver) {
  return driver.evaluate(`window.__blurDrag`)
}

/**
 * Drags the strength thumb for one second with real mouse moves, so every
 * throttle window sees a value change.
 */
async function dragStrength(driver) {
  const rects = await driver.evaluate(`(() => {
    const thumb = [...document.querySelectorAll('[role="slider"]')].find((node) => {
      return node.getAttribute('aria-label') === 'Blur'
    })
    if (thumb === undefined || thumb === null) return null
    // Radix wraps the thumb in a positioned span, so the slider root is two up.
    const root = thumb.parentElement?.parentElement
    if (root === undefined || root === null) return null
    const t = thumb.getBoundingClientRect()
    const r = root.getBoundingClientRect()
    return {
      start: { x: t.left + t.width / 2, y: t.top + t.height / 2 },
      end: { x: r.left + r.width * 0.92, y: t.top + t.height / 2 },
    }
  })()`)

  if (rects === null) {
    throw new Error('No Blur slider to drag')
  }

  const { start, end } = rects

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start.x, y: start.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: start.x,
    y: start.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  // Let the popover's preview throttle window expire, so the first drag move
  // sends its own leading request instead of a delayed trailing one.
  await sleep(THROTTLE_MS)
  await installDragProbe(driver)

  const startedAt = Date.now()
  let step = 0
  let point = start

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: start.x + (end.x - start.x) * DRAG_START_PROGRESS,
    y: start.y,
    button: 'left',
    buttons: 1,
  })

  while (Date.now() - startedAt < DRAG_MS) {
    step += 1

    const progress = Math.min(1, (Date.now() - startedAt) / DRAG_MS)

    point = { x: start.x + (end.x - start.x) * progress, y: start.y }

    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: point.x,
      y: point.y,
      button: 'left',
      buttons: 1,
    })

    const wait = Math.max(0, step * DRAG_STEP_MS - (Date.now() - startedAt))

    await sleep(wait)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  return Date.now() - startedAt
}

/**
 * Waits until the render count stops moving, so a trailing frame is counted.
 */
async function settleRenders(server) {
  let last = await readBlurPreviewRenders(server)

  for (let round = 0; round < 20; round += 1) {
    await sleep(200)

    const current = await readBlurPreviewRenders(server)

    if (current === last) {
      return current
    }

    last = current
  }

  return last
}

/**
 * The preview box matches the bar edges, the 12 px gap and a contained image.
 */
async function expectPreviewBox(driver) {
  const box = await driver.evaluate(`(() => {
    const overlay = document.querySelector('[data-blur-preview-overlay]')
    const bar = document.querySelector('[data-image-prompt-bar] [data-landmark="prompt-bar-shell"]')
    const image = document.querySelector('[data-blur-bar-preview-image]')
    if (overlay === null || bar === null || image === null) return null
    const o = overlay.getBoundingClientRect()
    const b = bar.getBoundingClientRect()
    return {
      left: o.left - b.left,
      right: b.right - o.right,
      gap: b.top - o.bottom,
      fit: getComputedStyle(image).objectFit,
    }
  })()`)

  if (box === null) {
    throw new Error('The preview box or the bar is missing')
  }

  if (Math.abs(box.left) > 1 || Math.abs(box.right) > 1) {
    throw new Error(`The preview box is off the bar by ${box.left} / ${box.right} px`)
  }

  if (Math.abs(box.gap - 12) > 1) {
    throw new Error(`The preview box gap is ${box.gap} px, not 12`)
  }

  if (box.fit !== 'contain') {
    throw new Error(`The preview image fit is ${box.fit}, not contain`)
  }
}

/**
 * Live Blur preview over the prompt bar: open popover, a 1 s drag with a
 * bounded render count and a fast first frame, Escape, version switch.
 */
async function blurBarPreviewCase(context) {
  const { driver, server } = context
  const first = await seedImage(server, `e2e blur bar first ${String(Date.now())}`)
  const second = await seedImage(server, `e2e blur bar second ${String(Date.now())}`, {
    presetId: 'seedream-5-0-flash',
    background: 'auto',
  })
  const firstOutput = first.outputs.find((entry) => {
    return entry.status === 'saved'
  })
  const secondOutput = second.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (firstOutput === undefined || secondOutput === undefined) {
    throw new Error('A seeded image has no saved output')
  }

  const firstVersionId = await seedCoverVersion(server, first, firstOutput)
  const secondVersionId = await seedCoverVersion(server, second, secondOutput)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openToolPicker(driver)
    await clickVisible(driver, '[data-tool-picker-row="blur_background"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="blur_background"]')`,
      WAIT_MS,
      'the Blur tool mode',
    )

    await pickGenerationSource(driver, first.preset.title)

    await startRequestLog(driver)
    await openBlurOptions(driver)
    await waitForPreview(driver, WAIT_MS)
    await expectPreviewBox(driver)

    const beforeHash = await previewHash(driver)
    const beforeSrc = await driver.evaluate(
      `document.querySelector('[data-blur-bar-preview-image]')?.getAttribute('src') ?? null`,
    )
    const beforeRequests = await readRequests(driver)
    const lastBefore = beforeRequests[beforeRequests.length - 1]

    if (lastBefore?.versionId !== firstVersionId) {
      throw new Error(`The preview used ${String(lastBefore?.versionId)} not ${firstVersionId}`)
    }

    // The popover stays open through the drag, so the preview cannot time out.
    await resetRequests(driver)
    await resetBlurPreviewRenders(server)
    const dragMs = await dragStrength(driver)

    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Blur"]')`,
      WAIT_MS,
      'the options popover',
    )

    await driver.waitFor(
      `(() => {
        const requests = window.__blurBarRequests ?? []
        return requests.length >= 1 && Number(requests[requests.length - 1].strength) >= 75
      })()`,
      WAIT_MS,
      'the final throttled Blur request',
    )

    const renders = await settleRenders(server)
    const probe = await readDragProbe(driver)
    const { firstMoveAt, requestAt, responseAt, decodeAt, firstFrameAt } = probe
    const maxRenders = Math.ceil(dragMs / THROTTLE_MS) + 2

    if (
      firstMoveAt === null ||
      requestAt === null ||
      responseAt === null ||
      decodeAt === null ||
      firstFrameAt === null
    ) {
      throw new Error(`The drag probe missed a timing: ${JSON.stringify(probe)}`)
    }

    const requestMs = Math.round(requestAt - firstMoveAt)
    const paintMs = Math.round(firstFrameAt - decodeAt)

    // One frame for the leading request. The paint budget starts after the new
    // image decodes, so only the rAF that follows counts against it.
    if (!(requestMs <= FRAME_BUDGET_MS)) {
      throw new Error(
        `The preview request was sent ${String(requestMs)} ms after the first drag move, more than ${String(FRAME_BUDGET_MS)}`,
      )
    }

    if (!(paintMs <= PAINT_BUDGET_MS)) {
      throw new Error(
        `The preview frame painted ${String(paintMs)} ms after the decoded image, more than ${String(PAINT_BUDGET_MS)}`,
      )
    }

    // Counts real renders, not throttle timers: the server counts engine runs.
    if (renders > maxRenders) {
      throw new Error(
        `The ${String(dragMs)} ms drag rendered ${String(renders)} frames, more than ${String(maxRenders)}`,
      )
    }

    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-blur-bar-preview-image]')
        return image !== null && image.getAttribute('src') !== ${JSON.stringify(beforeSrc)}
      })()`,
      WAIT_MS,
      'the new preview image',
    )

    const afterHash = await previewHash(driver)

    if (afterHash === beforeHash) {
      throw new Error('The preview did not change after the strength drag')
    }

    await driver.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
    await driver.waitFor(
      `!window.__e2e.exists('[data-blur-bar-preview]')`,
      HOVER_WAIT_MS,
      'the preview to hide on Escape',
    )

    await driver.clickText('Replace')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await waitForLabel(driver, `Use ${second.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${second.preset.title} generation`)

    await resetRequests(driver)
    await openBlurOptions(driver)
    await waitForPreview(driver, WAIT_MS)

    await driver.waitFor(
      `(() => {
        const requests = window.__blurBarRequests ?? []
        return requests.some((entry) => entry.versionId === ${JSON.stringify(secondVersionId)})
      })()`,
      WAIT_MS,
      'the switched version preview',
    )

    await setDpr(driver, 2)
    const shot = await driver.captureScreenshot('blur-bar-preview')
    console.log(`# screenshot ${shot}`)

    // Another tool and back must bring the bar preview again, not only after a restart.
    await pickBarTool(driver, 'upscale')
    await driver.waitFor(
      `!window.__e2e.exists('[data-blur-bar-preview]')`,
      WAIT_MS,
      'the Blur bar preview to close',
    )

    await pickBarTool(driver, 'blur_background')
    await openBlurOptions(driver)
    await waitForPreview(driver, WAIT_MS)

    console.log(
      `# blur bar preview: ${String(renders)} renders in a ${String(dragMs)} ms drag, first frame ${String(paintMs)} ms, hash ${String(beforeHash)} -> ${String(afterHash)}`,
    )
  } finally {
    await driver.send('Emulation.clearDeviceMetricsOverride').catch(() => null)
    await server.api(`/api/images/${first.id}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/images/${second.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const blurBarPreviewCases = [
  {
    name: 'tools/blur-bar-preview',
    run: blurBarPreviewCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
]
