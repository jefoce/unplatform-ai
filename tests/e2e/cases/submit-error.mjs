import fs from 'node:fs/promises'
import path from 'node:path'

import {
  clearPrompt,
  gotoTab,
  openApp,
  openImagePicker,
  pickerTab,
  proofPhase,
  resetLocal,
  setPrompt,
  waitForToastsToClear,
  waitPicker,
} from '../lib/dom.mjs'
import { connectFolder } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const COMPLETE_MS = 60_000
const WIDTH_TOLERANCE_PX = 1
const ERROR_TEXT = 'Reference 1 is missing. Relink or remove it.'
const FRAME_ERROR_TEXT = 'Start frame is missing. Relink or remove it.'
const PROOF_PHASE = proofPhase()

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function intersects(a, b) {
  return (
    a.left < b.right - 0.5 &&
    a.right > b.left + 0.5 &&
    a.top < b.bottom - 0.5 &&
    a.bottom > b.top + 0.5
  )
}

function assertInsideViewport(rect, viewport, label) {
  assert(
    rect.left >= -0.5 &&
      rect.top >= -0.5 &&
      rect.right <= viewport.width + 0.5 &&
      rect.bottom <= viewport.height + 0.5,
    `${label}: content leaves the viewport ${JSON.stringify({ rect, viewport })}`,
  )
}

async function waitGenerateSettled(driver, scopeSelector) {
  await driver.waitFor(
    `(() => {
      const scope = document.querySelector(${JSON.stringify(scopeSelector)})
      const nodes = [...(scope?.querySelectorAll('[data-landmark="generate-action"] button') ?? [])]
      const node = nodes.find((item) => {
        return item.getClientRects().length > 0 && item.closest('[inert]') === null
      })
      return node !== undefined && node.getAttribute('aria-busy') !== 'true'
    })()`,
    WAIT_MS,
    `the settled Generate button in ${scopeSelector}`,
  )
}

async function generateWidth(driver, scopeSelector) {
  const width = await driver.evaluate(`(() => {
    const scope = document.querySelector(${JSON.stringify(scopeSelector)})
    const buttons = [...(scope?.querySelectorAll('[data-landmark="generate-action"] button') ?? [])]
    const button = buttons.find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
    return button?.getBoundingClientRect().width ?? 0
  })()`)

  assert(width > 0, `No visible Generate button in ${scopeSelector}`)

  return width
}

async function promptErrorLayout(driver, params) {
  const { fieldSelector, label } = params
  const layout = await driver.evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(fieldSelector)})
    const indicator = field?.querySelector('[data-prompt-error] [data-error-indicator]')
    const action = [...document.querySelectorAll('[data-landmark="generate-action"]')].find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
    if (field === null || field === undefined || indicator === null || indicator === undefined) {
      return { isInsideField: false, isBottomRight: false, isInAction: false }
    }
    const fieldRect = field.getBoundingClientRect()
    const rect = indicator.getBoundingClientRect()
    const actionButton = action?.querySelector('button') ?? action
    const generateRect = actionButton?.getBoundingClientRect() ?? null
    return {
      isInsideField: rect.left >= fieldRect.left - 0.5 && rect.right <= fieldRect.right + 0.5 &&
        rect.top >= fieldRect.top - 0.5 && rect.bottom <= fieldRect.bottom + 0.5,
      isBottomRight: fieldRect.right - rect.right <= 24 && fieldRect.bottom - rect.bottom <= 24,
      isInAction: action !== null && action.contains(indicator),
      overlapsGenerate: generateRect !== null &&
        rect.left < generateRect.right - 0.5 && rect.right > generateRect.left + 0.5 &&
        rect.top < generateRect.bottom - 0.5 && rect.bottom > generateRect.top + 0.5,
      indicator: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      generate: generateRect === null ? null : {
        left: generateRect.left,
        top: generateRect.top,
        right: generateRect.right,
        bottom: generateRect.bottom,
      },
    }
  })()`)

  assert(layout.isInsideField, `${label}: the error indicator is outside the prompt field`)
  assert(
    layout.isBottomRight,
    `${label}: the error indicator is not at the bottom right of the prompt field`,
  )
  assert(!layout.isInAction, `${label}: the error indicator sits beside Generate`)
  assert(
    !layout.overlapsGenerate,
    `${label}: the error indicator overlaps Generate ${JSON.stringify(layout)}`,
  )
}

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  const shot = await driver.captureScreenshot(`${name}-${PROOF_PHASE}-${String(context.width)}`)
  console.log(`# proof ${shot}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function captureProof(context, driver, name) {
  await captureDpr2(context, driver, name)
}

async function reasonPopoverMetrics(driver, params) {
  const { text, generateSelector } = params

  return driver.evaluate(`(() => {
    const popover = [...document.querySelectorAll('[data-align].glass-warning')].find((node) => {
      return node.innerText.includes(${JSON.stringify(text)})
    })
    const row = popover?.querySelector('[data-error-indicator-row]')
    const message = row?.querySelector('p')
    const generate = document.querySelector(${JSON.stringify(generateSelector)})
    const rectOf = (node) => {
      if (node === null || node === undefined) return null
      const rect = node.getBoundingClientRect()
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      }
    }
    return {
      popover: rectOf(popover),
      row: rectOf(row),
      message: rectOf(message),
      generate: rectOf(generate),
      text: message?.textContent?.trim() ?? '',
      scrollWidth: message?.scrollWidth ?? 0,
      clientWidth: message?.clientWidth ?? 0,
      scrollHeight: message?.scrollHeight ?? 0,
      clientHeight: message?.clientHeight ?? 0,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    }
  })()`)
}

async function generateButtonMetrics(driver, scopeSelector) {
  return driver.evaluate(`(() => {
    const scope = document.querySelector(${JSON.stringify(scopeSelector)})
    const button = [...(scope?.querySelectorAll('[data-landmark="generate-action"] button') ?? [])].find(
      (node) => {
        return node.getClientRects().length > 0 && node.closest('[inert]') === null
      },
    )
    if (button === undefined) return null
    const described = (button.getAttribute('aria-describedby') ?? '')
      .split(/\\s+/)
      .filter((id) => id !== '')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
    return {
      disabled: button.disabled === true,
      className: button.className,
      described,
      text: button.innerText.trim(),
    }
  })()`)
}

async function waitBrokenTileFit(driver, scopeSelector, label) {
  await driver.waitFor(
    `(() => {
      const scope = document.querySelector(${JSON.stringify(scopeSelector)})
      const overlay = scope?.querySelector('[data-broken-overlay]')
      if (overlay === null || overlay === undefined) return false
      const labels = [...overlay.querySelectorAll('button')].map((button) => {
        return button.innerText.trim()
      })
      return overlay.querySelector('[data-broken-title]') !== null &&
        labels.includes('Relink') && labels.includes('Remove')
    })()`,
    WAIT_MS,
    `the ${label} tile title and actions`,
  )

  const fit = await driver.evaluate(`(() => {
    const scope = document.querySelector(${JSON.stringify(scopeSelector)})
    const overlay = scope.querySelector('[data-broken-overlay]')
    const title = overlay.querySelector('[data-broken-title]')
    const tile = overlay.parentElement
    const actions = [...overlay.querySelectorAll('button')]
    const nodes = [title, ...actions]
    const tileRect = tile.getBoundingClientRect()
    const rects = nodes.map((node) => node.getBoundingClientRect())
    const contentsFit = nodes.every((node) => node.scrollWidth <= node.clientWidth + 0.5)
    const inset = rects.every((rect) => {
      return rect.left >= tileRect.left + 3 && rect.top >= tileRect.top + 3 &&
        rect.right <= tileRect.right - 3 && rect.bottom <= tileRect.bottom - 3
    })
    const overlap = rects.some((rect, index) => {
      return rects.slice(index + 1).some((other) => {
        return rect.left < other.right - 0.5 && rect.right > other.left + 0.5 &&
          rect.top < other.bottom - 0.5 && rect.bottom > other.top + 0.5
      })
    })
    const box = overlay.getBoundingClientRect()
    const insideOverlay = nodes.every((node) => {
      const rect = node.getBoundingClientRect()
      return rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5 &&
        rect.top >= box.top - 0.5 && rect.bottom <= box.bottom + 0.5
    })
    const overlayFits = overlay.scrollWidth <= overlay.clientWidth + 0.5 &&
      overlay.scrollHeight <= overlay.clientHeight + 0.5
    return {
      isOk: contentsFit && inset && !overlap && insideOverlay && overlayFits,
      contentsFit,
      inset,
      overlap,
      insideOverlay,
      overlayFits,
      tileRect: { left: tileRect.left, top: tileRect.top, right: tileRect.right, bottom: tileRect.bottom },
      rects: rects.map((rect) => {
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
      }),
      overlaySize: {
        clientWidth: overlay.clientWidth,
        clientHeight: overlay.clientHeight,
        scrollWidth: overlay.scrollWidth,
        scrollHeight: overlay.scrollHeight,
      },
    }
  })()`)

  if (!fit.isOk) {
    throw new Error(`${label}: tile labels and actions do not fit ${JSON.stringify(fit)}`)
  }
}

async function pickFolderFile(driver, folderName, fileName) {
  await waitPicker(driver)
  await driver.waitFor(
    `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === ${JSON.stringify(folderName)})`,
    WAIT_MS,
    'the folder tab',
  )
  await pickerTab(driver, folderName)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label=${JSON.stringify(`Select ${fileName}`)}]')`,
    WAIT_MS,
    `the folder tile ${fileName}`,
  )
  await driver.clickLabel(`Select ${fileName}`)
}

async function closePickerIfOpen(driver) {
  const isOpen = await driver.evaluate(`window.__e2e.exists('[aria-label="Close picker"]')`)

  if (!isOpen) {
    return
  }

  await driver.clickLabel('Close picker')
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Close picker"]')`,
    WAIT_MS,
    'the picker to close',
  )
}

async function waitImageRefs(driver, count) {
  await driver.waitFor(
    `window.__e2e.all('[data-image-references] [data-reference-id]').length === ${String(count)}`,
    WAIT_MS,
    `${String(count)} image references`,
  )
}

async function waitCompletedImage(server, prompt) {
  const deadline = Date.now() + COMPLETE_MS

  while (Date.now() < deadline) {
    const result = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)

    if (result.items.some((item) => item.status === 'completed')) {
      return
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 250)
    })
  }

  throw new Error('The mock image generation did not complete')
}

async function missingReferenceCase(context) {
  const { driver, server } = context
  const prompt = `e2e missing reference ${String(Date.now())}`
  const folderDir = path.join(server.storageRoot, 'e2e-missing-reference')
  const file = path.join(folderDir, 'missing.png')

  await fs.mkdir(folderDir, { recursive: true })
  await fs.copyFile(new URL('../../fixtures/media/sample.png', import.meta.url), file)
  const folder = await connectFolder(server, folderDir)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar]')`,
      WAIT_MS,
      'the image prompt bar',
    )
    await driver.waitFor(
      `!window.__e2e.exists('[data-image-prompt-input] [data-error-indicator]')`,
      WAIT_MS,
      'the untouched image prompt badge',
    )
    await setPrompt(driver, 'e2e missing reference touched')
    await clearPrompt(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-input] [data-prompt-error] [data-error-indicator]')`,
      WAIT_MS,
      'the touched empty image prompt error',
    )
    await promptErrorLayout(driver, {
      fieldSelector: '[data-image-prompt-input]',
      label: 'image bar touched prompt',
    })
    await waitGenerateSettled(driver, '[data-image-prompt-bar]')
    const widthWithPromptError = await generateWidth(driver, '[data-image-prompt-bar]')
    await setPrompt(driver, prompt)
    await driver.waitFor(
      `!window.__e2e.exists('[data-image-prompt-input] [data-prompt-error] [data-error-indicator]')`,
      WAIT_MS,
      'the cleared empty image prompt error',
    )
    await waitGenerateSettled(driver, '[data-image-prompt-bar]')
    const widthWithoutError = await generateWidth(driver, '[data-image-prompt-bar]')
    assert(
      Math.abs(widthWithoutError - widthWithPromptError) <= WIDTH_TOLERANCE_PX,
      `The image Generate width changed from ${String(widthWithoutError)} to ${String(widthWithPromptError)} with the prompt error`,
    )
    await openImagePicker(driver)
    await driver.waitFor(
      `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === ${JSON.stringify(folder.name)})`,
      WAIT_MS,
      'the folder tab',
    )
    await pickerTab(driver, folder.name)
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Select missing.png"]')`,
      WAIT_MS,
      'the folder tile',
    )
    await driver.clickLabel('Select missing.png')
    await waitImageRefs(driver, 1)
    await driver.clickLabel('Close picker')
    await driver.waitFor(
      `!window.__e2e.exists('[aria-label="Close picker"]')`,
      WAIT_MS,
      'the picker to close',
    )
    await fs.rm(file)
    await driver.reload()
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar]')`,
      WAIT_MS,
      'the reloaded image prompt bar',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-image-references]').some((node) => node.innerText.includes('File missing'))`,
      WAIT_MS,
      'the missing reference tile',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] button').some((button) => button.innerText.trim() === 'Relink')`,
      WAIT_MS,
      'the Relink action',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] button').some((button) => button.innerText.trim() === 'Remove')`,
      WAIT_MS,
      'the Remove action',
    )
    await waitBrokenTileFit(driver, '[data-image-references]', 'image missing reference')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-input] [data-prompt-error] [data-error-indicator]')`,
      WAIT_MS,
      'the image prompt error indicator',
    )
    await promptErrorLayout(driver, {
      fieldSelector: '[data-image-prompt-input]',
      label: 'image bar',
    })
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === true`,
      WAIT_MS,
      'the blocked Generate button',
    )
    await driver.click('[data-image-prompt-input] [data-prompt-error] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(ERROR_TEXT)})`,
      WAIT_MS,
      'the missing reference reason',
    )
    await captureProof(context, driver, 'error-reason-image')

    const reasonLayout = await reasonPopoverMetrics(driver, {
      text: ERROR_TEXT,
      generateSelector: '[data-image-prompt-bar] [data-landmark="generate-action"] button',
    })

    assert(reasonLayout.popover !== null, 'The image reason popover is not open')
    assert(reasonLayout.generate !== null, 'The image Generate button has no rect')
    assertInsideViewport(reasonLayout.popover, reasonLayout.viewport, 'image reason popover')
    assert(
      !intersects(reasonLayout.popover, reasonLayout.generate),
      `The image reason popover overlaps Generate ${JSON.stringify(reasonLayout)}`,
    )
    assert(
      reasonLayout.popover.bottom <= reasonLayout.generate.top + 0.5,
      `The image reason popover is not above Generate ${JSON.stringify(reasonLayout)}`,
    )
    assert(
      reasonLayout.text === ERROR_TEXT,
      `The image reason text was ${JSON.stringify(reasonLayout.text)}`,
    )
    assert(
      reasonLayout.scrollWidth <= reasonLayout.clientWidth + 0.5 &&
        reasonLayout.scrollHeight <= reasonLayout.clientHeight + 0.5,
      `The image reason text is clipped ${JSON.stringify(reasonLayout)}`,
    )

    const before = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)

    if (before.items.length !== 0) {
      throw new Error(`A blocked draft created ${String(before.items.length)} history items`)
    }

    await captureDpr2(context, driver, 'submit-error-image-prompt')
    await captureDpr2(context, driver, 'references-missing-state')

    const removed = await driver.evaluate(`(() => {
      const button = window.__e2e.all('[data-image-references] button').find((item) => {
        return item.innerText.trim() === 'Remove'
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!removed) {
      throw new Error('No Remove action on the missing reference tile')
    }

    await waitImageRefs(driver, 0)
    await driver.waitFor(
      `!window.__e2e.exists('[data-image-prompt-bar] [data-error-indicator]')`,
      WAIT_MS,
      'the cleared image prompt error',
    )
    await waitGenerateSettled(driver, '[data-image-prompt-bar]')
    const widthWithoutErrorAgain = await generateWidth(driver, '[data-image-prompt-bar]')
    assert(
      Math.abs(widthWithoutErrorAgain - widthWithoutError) <= WIDTH_TOLERANCE_PX,
      `The image Generate width changed from ${String(widthWithoutError)} to ${String(widthWithoutErrorAgain)} after clearing the error`,
    )
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
      WAIT_MS,
      'the enabled Generate button',
    )

    await driver.click('[data-image-prompt-bar] [data-demo-model-trigger="image"]')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Search models"]')`,
      WAIT_MS,
      'the image model picker',
    )
    const selected = await driver.evaluate(`(() => {
      const row = window.__e2e.all('button').find((button) => {
        return button.innerText.trim().startsWith('Seedream 5 Flash')
      })
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    if (!selected) {
      throw new Error('No Seedream 5 Flash model row')
    }

    await driver.waitFor(
      `!window.__e2e.exists('[aria-label="Search models"]')`,
      WAIT_MS,
      'the model picker to close',
    )
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
      WAIT_MS,
      'the enabled Generate button on the new model',
    )
    await driver.click('[data-image-prompt-bar] [data-landmark="generate-action"] button')
    await waitCompletedImage(server, prompt)
    await captureDpr2(context, driver, 'submit-error-complete')
    console.log(`# submit-error ${String(context.width)} blocked, cleared and generated`)
  } finally {
    await fs.rmdir(folderDir).catch(() => {})
    await server.api(`/api/folders/${folder.id}`, { method: 'DELETE' }).catch(() => {})
  }
}

async function missingVideoTilesCase(context) {
  const { driver, server } = context
  const folderDir = path.join(server.storageRoot, 'e2e-missing-video-tiles')
  const refFile = path.join(folderDir, 'missing-ref.png')
  const frameFile = path.join(folderDir, 'missing-frame.png')

  await fs.mkdir(folderDir, { recursive: true })
  await fs.copyFile(new URL('../../fixtures/media/sample.png', import.meta.url), refFile)
  await fs.copyFile(new URL('../../fixtures/media/sample.png', import.meta.url), frameFile)
  const folder = await connectFolder(server, folderDir)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.videoDraft])
    await gotoTab(driver, 'Video')
    await driver.waitFor(
      `window.__e2e.exists('[data-generator-panel]')`,
      WAIT_MS,
      'the generator panel',
    )
    await driver.clickText('Frames')
    await driver.waitFor(
      `window.__e2e.exists('[data-generator-panel] [aria-label="Start frame"]')`,
      WAIT_MS,
      'the start frame slot',
    )
    await driver.waitFor(
      `!window.__e2e.exists('[data-prompt-card] [data-error-indicator]')`,
      WAIT_MS,
      'the untouched video prompt badge',
    )
    await setPrompt(driver, 'e2e missing video touched')
    await clearPrompt(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-prompt-card] [data-prompt-error] [data-error-indicator]')`,
      WAIT_MS,
      'the touched empty video prompt error',
    )
    await waitGenerateSettled(driver, '[data-generate-footer]')
    const widthWithPromptError = await generateWidth(driver, '[data-generate-footer]')
    await setPrompt(driver, 'e2e missing video tiles')
    await driver.waitFor(
      `!window.__e2e.exists('[data-prompt-card] [data-prompt-error] [data-error-indicator]')`,
      WAIT_MS,
      'the cleared empty video prompt error',
    )
    await waitGenerateSettled(driver, '[data-generate-footer]')
    const widthWithoutError = await generateWidth(driver, '[data-generate-footer]')
    assert(
      Math.abs(widthWithoutError - widthWithPromptError) <= WIDTH_TOLERANCE_PX,
      `The video Generate width changed from ${String(widthWithoutError)} to ${String(widthWithPromptError)} with the prompt error`,
    )
    await driver.clickLabel('Start frame')
    await pickFolderFile(driver, folder.name, 'missing-frame.png')
    await driver.waitFor(
      `window.__e2e.exists('[data-frame-slot-trigger] [aria-label="Preview start frame"]')`,
      WAIT_MS,
      'the start frame preview',
    )
    await closePickerIfOpen(driver)

    await driver.clickText('References')
    await driver.waitFor(
      `window.__e2e.exists('[data-references-box]')`,
      WAIT_MS,
      'the references tab',
    )
    await driver.waitFor(
      `window.__e2e.exists('[data-landmark="references-empty"]')`,
      WAIT_MS,
      'the empty references picker button',
    )
    await driver.click('[data-landmark="references-empty"]')
    await pickFolderFile(driver, folder.name, 'missing-ref.png')
    await driver.waitFor(
      `window.__e2e.all('[data-references-box] [data-reference-id]').length === 1`,
      WAIT_MS,
      'one video reference',
    )
    await closePickerIfOpen(driver)
    await fs.rm(refFile)
    await fs.rm(frameFile)
    await driver.reload()
    await driver.waitFor(
      `window.__e2e.exists('[data-generator-panel]')`,
      WAIT_MS,
      'the reloaded generator panel',
    )
    await setPrompt(driver, 'e2e missing video tiles')

    const hasReferences = await driver.evaluate(`window.__e2e.exists('[data-references-box]')`)

    if (!hasReferences) {
      await driver.clickText('References')
      await driver.waitFor(
        `window.__e2e.exists('[data-references-box]')`,
        WAIT_MS,
        'the references tab after reload',
      )
    }

    await driver.waitFor(
      `(() => {
        const box = document.querySelector('[data-references-box]')
        return box !== null && box.innerText.includes('File missing')
      })()`,
      WAIT_MS,
      'the missing video reference tile',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-references-box] [data-broken-overlay] button').some((button) => button.innerText.trim() === 'Relink')`,
      WAIT_MS,
      'the video reference Relink action',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-references-box] [data-broken-overlay] button').some((button) => button.innerText.trim() === 'Remove')`,
      WAIT_MS,
      'the video reference Remove action',
    )
    await waitBrokenTileFit(driver, '[data-references-box]', 'video missing reference')
    await driver.waitFor(
      `window.__e2e.exists('[data-prompt-card] [data-prompt-error] [data-error-indicator]')`,
      WAIT_MS,
      'the video prompt error indicator on the references tab',
    )
    await promptErrorLayout(driver, {
      fieldSelector: '[data-prompt-card]',
      label: 'video panel references tab',
    })
    await waitGenerateSettled(driver, '[data-generate-footer]')
    const widthWithError = await generateWidth(driver, '[data-generate-footer]')
    assert(
      Math.abs(widthWithError - widthWithoutError) <= WIDTH_TOLERANCE_PX,
      `The video Generate width changed from ${String(widthWithoutError)} to ${String(widthWithError)}`,
    )
    await driver.click('[data-prompt-card] [data-prompt-error] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(ERROR_TEXT)})`,
      WAIT_MS,
      'the missing video reference reason',
    )
    await captureDpr2(context, driver, 'submit-error-video-prompt')
    await captureDpr2(context, driver, 'references-missing-video-state')

    await driver.click('[data-prompt-card] [data-prompt-error] [data-error-indicator]')
    await driver.waitFor(
      `document.querySelector('[data-prompt-card] [data-prompt-error] [data-error-indicator]')?.getAttribute('aria-expanded') !== 'true'`,
      WAIT_MS,
      'the missing video reference reason popover to close',
    )
    const removed = await driver.evaluate(`(() => {
      const button = window.__e2e.all('[data-references-box] [data-broken-overlay] button').find((item) => {
        return item.innerText.trim() === 'Remove'
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!removed) {
      throw new Error('No Remove action on the missing video reference tile')
    }

    await driver.waitFor(
      `window.__e2e.all('[data-references-box] [data-reference-id]').length === 0`,
      WAIT_MS,
      'the removed video reference',
    )
    await waitGenerateSettled(driver, '[data-generate-footer]')
    await driver.click('[data-prompt-card] [data-prompt-error] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(FRAME_ERROR_TEXT)})`,
      WAIT_MS,
      'the missing start frame reason on the references tab',
    )
    await captureProof(context, driver, 'blocked-generate-missing-frame')

    const referencesBlocked = await generateButtonMetrics(driver, '[data-generate-footer]')

    assert(referencesBlocked !== null, 'The video Generate button has no metrics')
    assert(
      referencesBlocked.disabled,
      `The references tab Generate is enabled with a missing start frame ${JSON.stringify(referencesBlocked)}`,
    )
    assert(
      referencesBlocked.className.includes('bg-accent-disabled') &&
        referencesBlocked.className.includes('text-accent-disabled-fg') &&
        !referencesBlocked.className.includes('accent-surface'),
      `The references tab Generate is not dimmed ${JSON.stringify(referencesBlocked)}`,
    )
    assert(
      referencesBlocked.described.includes(FRAME_ERROR_TEXT),
      `The references tab Generate has no frame error description ${JSON.stringify(referencesBlocked)}`,
    )
    await driver.click('[data-prompt-card] [data-prompt-error] [data-error-indicator]')
    await driver.waitFor(
      `document.querySelector('[data-prompt-card] [data-prompt-error] [data-error-indicator]')?.getAttribute('aria-expanded') !== 'true'`,
      WAIT_MS,
      'the missing start frame reason popover to close',
    )
    await driver.clickText('Frames')
    await driver.waitFor(
      `(() => {
        const slots = [...document.querySelectorAll('[data-frame-slot-trigger]')]
        return slots.length > 0 && slots[0].innerText.includes('File missing')
      })()`,
      WAIT_MS,
      'the missing start frame slot',
    )
    await driver.waitFor(
      `[...document.querySelectorAll('[data-frame-slot-trigger] [data-broken-overlay] button')].some((button) => button.innerText.trim() === 'Remove')`,
      WAIT_MS,
      'the missing frame Remove text action',
    )
    await driver.waitFor(
      `[...document.querySelectorAll('[data-frame-slot-trigger] [data-broken-overlay] button')].some((button) => button.innerText.trim() === 'Relink')`,
      WAIT_MS,
      'the missing frame Relink action',
    )
    await waitBrokenTileFit(driver, '[data-frame-slot-trigger]', 'video missing frame slot')
    await driver.waitFor(
      `window.__e2e.exists('[data-prompt-card] [data-prompt-error] [data-error-indicator]')`,
      WAIT_MS,
      'the video prompt error indicator on the frames tab',
    )
    await promptErrorLayout(driver, {
      fieldSelector: '[data-prompt-card]',
      label: 'video panel frames tab',
    })
    await waitGenerateSettled(driver, '[data-generate-footer]')
    const framesBlocked = await generateButtonMetrics(driver, '[data-generate-footer]')

    assert(framesBlocked !== null, 'The frames tab Generate button has no metrics')
    assert(
      framesBlocked.disabled &&
        framesBlocked.className.includes('bg-accent-disabled') &&
        framesBlocked.described.includes(FRAME_ERROR_TEXT),
      `The frames tab Generate is not blocked by the missing frame ${JSON.stringify(framesBlocked)}`,
    )
    const widthWithFrameError = await generateWidth(driver, '[data-generate-footer]')
    assert(
      Math.abs(widthWithFrameError - widthWithoutError) <= WIDTH_TOLERANCE_PX,
      `The video Generate width changed from ${String(widthWithoutError)} to ${String(widthWithFrameError)} with the frame error`,
    )
    await driver.click('[data-prompt-card] [data-prompt-error] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(FRAME_ERROR_TEXT)})`,
      WAIT_MS,
      'the missing start frame reason',
    )
    await captureDpr2(context, driver, 'submit-error-video-prompt-frame')
    console.log(`# submit-error-video ${String(context.width)} missing reference and frame`)
  } finally {
    await fs.rmdir(folderDir).catch(() => {})
    await server.api(`/api/folders/${folder.id}`, { method: 'DELETE' }).catch(() => {})
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/**',
  'src/features/image-generator/**',
  'src/features/shared/**',
  'src/core/validation/**',
  'src/core/provider-errors/**',
  'src/lib/submit-error.ts',
  'src/lib/use-uploads-refresh.ts',
]

export const submitErrorCases = [
  {
    name: 'submit-error/missing-reference',
    run: missingReferenceCase,
    needsSeed: false,
    fresh: true,
    serverEnv: { E2E_CAN_CHOOSE_FILES: '1' },
  },
  {
    name: 'submit-error/missing-video-tiles',
    run: missingVideoTilesCase,
    needsSeed: false,
    fresh: true,
    serverEnv: { E2E_CAN_CHOOSE_FILES: '1' },
  },
]
