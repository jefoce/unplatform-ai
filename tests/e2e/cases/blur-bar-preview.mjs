import {
  gotoTab,
  openApp,
  pickerTab,
  setDpr,
  setView,
  waitForLabel,
  waitPicker,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 60_000
const HOVER_WAIT_MS = 1_000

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

async function coverIdOf(server, recordId) {
  const stack = await server.api(`/api/edits/${recordId}`)

  return stack.coverId
}

async function startRequestLog(driver) {
  await driver.evaluate(`(() => {
    window.__blurBarRequests = []
    if (window.__blurBarFetchWrapped === true) return
    window.__blurBarFetchWrapped = true
    const original = window.fetch
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      if (url.includes('/api/tools/blur-preview')) {
        try {
          window.__blurBarRequests.push(JSON.parse(init?.body ?? '{}'))
        } catch (error) {
          window.__blurBarRequests.push({ error: String(error) })
        }
      }
      return original(input, init)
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

async function dragStrength(driver) {
  const rect = await driver.evaluate(`(() => {
    const slider = document.querySelector('[aria-label="Blur strength"]')
    if (slider === null) return null
    const box = slider.getBoundingClientRect()
    return { left: box.left, top: box.top, width: box.width, height: box.height }
  })()`)

  if (rect === null) {
    throw new Error('The Blur strength slider is missing')
  }

  const y = rect.top + rect.height / 2
  const from = rect.left + rect.width * 0.2
  const to = rect.left + rect.width * 0.8

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: from,
    y,
    button: 'left',
    clickCount: 1,
  })

  for (let step = 1; step <= 10; step += 1) {
    const x = from + ((to - from) * step) / 10

    await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 1 })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: to,
    y,
    button: 'left',
    clickCount: 1,
  })
}

/**
 * Live Blur preview over the prompt bar: hover, coalesced drag, Escape, version switch.
 */
async function blurBarPreviewCase(context) {
  const { driver, server } = context
  const first = await seedImage(server, `e2e blur bar first ${String(Date.now())}`)
  const second = await seedImage(server, `e2e blur bar second ${String(Date.now())}`)
  const firstOutput = first.outputs.find((entry) => {
    return entry.status === 'saved'
  })
  const secondOutput = second.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (firstOutput === undefined || secondOutput === undefined) {
    throw new Error('A seeded image has no saved output')
  }

  const firstVersionId = await coverIdOf(server, first.id)
  const secondVersionId = await coverIdOf(server, second.id)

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
    await driver.hover('[data-image-prompt-bar] [aria-label^="Blur "]')
    await waitForPreview(driver, HOVER_WAIT_MS)

    const beforeHash = await previewHash(driver)
    const beforeRequests = await readRequests(driver)
    const lastBefore = beforeRequests[beforeRequests.length - 1]

    if (lastBefore?.versionId !== firstVersionId) {
      throw new Error(`The preview used ${String(lastBefore?.versionId)} not ${firstVersionId}`)
    }

    await clickVisible(driver, '[data-image-prompt-bar] [aria-label^="Blur "]')
    await resetRequests(driver)
    await dragStrength(driver)

    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Blur strength"]')`,
      WAIT_MS,
      'the options popover',
    )

    await driver.waitFor(
      `(() => {
        const requests = window.__blurBarRequests ?? []
        return requests.length >= 1 && Number(requests[requests.length - 1].strength) >= 75
      })()`,
      WAIT_MS,
      'the final coalesced Blur request',
    )

    const duringDrag = await readRequests(driver)

    if (duringDrag.length !== 1) {
      throw new Error(`The drag sent ${String(duringDrag.length)} preview requests`)
    }

    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-blur-bar-preview-image]')
        return image !== null && image.getAttribute('src') !== null
      })()`,
      WAIT_MS,
      'the new preview image',
    )

    const afterHash = await previewHash(driver)

    if (afterHash === beforeHash) {
      throw new Error('The preview did not change after the strength drag')
    }

    await driver.pressKey('Escape')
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
    await driver.hover('[data-image-prompt-bar] [aria-label^="Blur "]')
    await waitForPreview(driver, HOVER_WAIT_MS)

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
    console.log(
      `# blur bar preview: one request for the drag, hash ${String(beforeHash)} -> ${String(afterHash)}`,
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
  },
]
