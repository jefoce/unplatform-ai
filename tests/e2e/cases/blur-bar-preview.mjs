import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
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
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 60_000
const HOVER_WAIT_MS = 1_000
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

/**
 * A plain record has no version stack. The bar preview needs a cover version,
 * so seed one that points at the saved output.
 */
async function seedCoverVersion(server, record, output) {
  const versionId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const stack = {
    recordId: record.id,
    coverId: versionId,
    versions: [
      {
        id: versionId,
        parentId: null,
        toolId: 'original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: versionId }),
  })

  return versionId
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

/**
 * The preview shows while the options popover is open, so a click opens it.
 */
async function openBlurOptions(driver) {
  await driver.mouseClick('[data-image-prompt-bar] [aria-label^="Blur "]')
}

async function raiseStrength(driver) {
  for (let step = 0; step < 3; step += 1) {
    await driver.evaluate(`(() => {
      const slider = document.querySelector('[aria-label="Blur"]')
      if (slider === null) return
      slider.focus()
      slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, cancelable: true }))
    })()`)
  }

  await driver.waitFor(
    `Number(document.querySelector('[aria-label="Blur"]')?.getAttribute('aria-valuenow') ?? 0) >= 75`,
    WAIT_MS,
    'the Blur value to rise',
  )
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
 * Live Blur preview over the prompt bar: open popover, coalesced drag, Escape, version switch.
 */
async function blurBarPreviewCase(context) {
  const { driver, server } = context
  const first = await seedImage(server, `e2e blur bar first ${String(Date.now())}`)
  const second = await seedImage(server, `e2e blur bar second ${String(Date.now())}`, {
    presetId: 'seedream-5-0-flash',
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
    await raiseStrength(driver)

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
      'the final coalesced Blur request',
    )

    const duringDrag = await readRequests(driver)

    if (duringDrag.length !== 1) {
      throw new Error(`The drag sent ${String(duringDrag.length)} preview requests`)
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
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
]
