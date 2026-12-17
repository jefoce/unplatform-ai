import sharp from 'sharp'

import { dropFile, gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { assertChecker, assertNoChecker, seedAlpha } from './alpha-checker.mjs'

const WAIT_MS = 30_000
const STAGE = '[data-mask-stage]'
const STAGE_CONTENT = '[data-mask-stage-content]'
const TOOL_FOOTER = '[data-tool-panel-footer]'
const VIEWER = '[role="dialog"]'
const BLUR_PREVIEW = '[data-blur-preview]'
const BLUR_SURFACE = '[role="dialog"] div:has(> [data-blur-preview])'
const STUDIO = 'main[data-landmark="studio-main"]:not([hidden])'
const PROMPT_EDITOR = `${STUDIO} [data-prompt-editor]`
const PROMPT_CHIP = `${PROMPT_EDITOR} [data-beautiful-mention]`

const TRANSPARENT_PREVIEW = await sharp({
  create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
  .png()
  .toBuffer()

const TRANSPARENT_PREVIEW_URL = `data:image/png;base64,${TRANSPARENT_PREVIEW.toString('base64')}`

async function uploadFile(params) {
  const { server, name, type, bytes } = params
  const form = new FormData()

  form.append('file', new Blob([bytes], { type }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name} failed: ${String(response.status)}`)
  }

  return response.json()
}

async function alphaUpload() {
  const center = await sharp({
    create: { width: 32, height: 32, channels: 4, background: { r: 214, g: 62, b: 62, alpha: 1 } },
  })
    .png()
    .toBuffer()

  return sharp({
    create: { width: 96, height: 96, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: center, left: 32, top: 32 }])
    .png()
    .toBuffer()
}

async function opaqueUpload() {
  return sharp({
    create: { width: 96, height: 96, channels: 3, background: { r: 40, g: 120, b: 200 } },
  })
    .jpeg()
    .toBuffer()
}

async function sleep(ms) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function surfaceSample(driver, scope) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(scope)})
    if (node === null) return null
    let checker = node.matches('[data-alpha-checker]') ? node : node.querySelector('[data-alpha-checker]')
    if (checker === null) checker = node.closest('[data-alpha-checker]')
    const image = node.matches('img') ? node : node.querySelector('img:not([aria-hidden="true"])')
    // The Blur preview paints the checker on the photo so it never grows past it.
    if (checker === null && image !== null && image.hasAttribute('data-blur-photo')) {
      if (getComputedStyle(image).backgroundImage !== 'none') checker = image
    }
    const target = checker ?? image ?? node
    const box = target.getBoundingClientRect()
    return {
      hasChecker: checker !== null,
      rect: { x: box.x, y: box.y, width: box.width, height: box.height },
    }
  })()`)
}

async function assertSurface(driver, label, scope, shouldHaveChecker) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(scope)})`,
    WAIT_MS,
    `the ${label} surface`,
  )
  await driver.waitFor(
    `(() => {
      const scope = document.querySelector(${JSON.stringify(scope)})
      if (scope === null) return false
      const imgs = scope.matches('img') ? [scope] : [...scope.querySelectorAll('img')]
      return imgs.every((img) => img.complete && img.naturalWidth > 0)
    })()`,
    WAIT_MS,
    `the loaded ${label} image`,
  )

  const sample = await surfaceSample(driver, scope)

  if (sample === null) {
    throw new Error(`No ${label} surface at ${scope}`)
  }

  if (sample.hasChecker !== shouldHaveChecker) {
    throw new Error(
      `${label} checker ${sample.hasChecker ? 'found' : 'missing'}, expected ${shouldHaveChecker ? 'one' : 'none'}`,
    )
  }

  if (shouldHaveChecker) {
    await assertChecker(driver, label, sample.rect)
    return
  }

  await assertNoChecker(driver, label, sample.rect)
}

async function openTool(driver, label) {
  await driver.clickLabel('Tools')
  await driver.waitFor(
    `window.__e2e.all('[data-tools-menu] [role="menuitem"]').some((node) => node.innerText.trim() === ${JSON.stringify(label)})`,
    WAIT_MS,
    `the ${label} tool item`,
  )

  const clicked = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[data-tools-menu] [role="menuitem"]').find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item === undefined) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${label} tool item`)
  }

  await sleep(300)
}

async function dismissReplaceMaskConfirm(driver) {
  const hasConfirm = `document.body.innerText.includes('Replace the current mask?')`

  // The prompt appears only when the mask primary resolves to a new upload.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await driver.evaluate(hasConfirm)) {
      break
    }

    await sleep(100)
  }

  if (!(await driver.evaluate(hasConfirm))) {
    return
  }

  const cancelled = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.innerText.includes('Replace the current mask?')
    })
    const button = [...(dialog?.querySelectorAll('button') ?? [])].find((node) => {
      return node.innerText.trim() === 'Cancel'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!cancelled) {
    throw new Error('The replace mask confirm has no Cancel button')
  }

  await driver.waitFor(
    `!document.body.innerText.includes('Replace the current mask?')`,
    WAIT_MS,
    'the replace mask confirm to close',
  )
}

async function waitPickerSettled(driver) {
  let previous = -1
  let stable = 0

  // The uploads list arrives asynchronously, so a tile added late shifts the grid.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const count = await driver.evaluate(`window.__e2e.all('[data-picker-tile]').length`)

    if (count === previous && count > 0) {
      stable += 1
      if (stable >= 4) {
        return
      }
    } else {
      stable = 0
      previous = count
    }

    await sleep(150)
  }
}

async function closeTool(driver) {
  const hasFooter = await driver.evaluate(`window.__e2e.exists(${JSON.stringify(TOOL_FOOTER)})`)

  if (!hasFooter) {
    await driver.clickText('Cancel')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(STAGE)})`,
      WAIT_MS,
      'the mask editor to close',
    )

    return
  }

  const closed = await driver.evaluate(`(() => {
    const footer = document.querySelector(${JSON.stringify(TOOL_FOOTER)})
    if (footer === null) return false
    const button = footer.querySelector('button')
    if (button === null) return false
    button.click()
    return true
  })()`)

  if (!closed) {
    throw new Error('No open tool panel to close')
  }

  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(TOOL_FOOTER)})`,
    WAIT_MS,
    'the tool panel to close',
  )
}

async function selectVersion(driver, versionId) {
  await driver.click(`[data-edit-version="${versionId}"] [data-version-open]`)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-version-stage="${versionId}"]')`,
    WAIT_MS,
    `version ${versionId} on stage`,
  )
  await sleep(200)
}

async function reopenViewer(driver, outputId, versionId) {
  await openAlphaViewer(driver, outputId)
  await selectVersion(driver, versionId)
}

async function waitViewerImage(driver) {
  await driver.waitFor(
    `(() => {
      const imgs = [...document.querySelectorAll('[role="dialog"] img:not([aria-hidden="true"])')]
      return imgs.some((img) => img.complete && img.naturalWidth > 0 && img.style.opacity !== '0')
    })()`,
    WAIT_MS,
    'the loaded viewer image',
  )
}

async function openAlphaViewer(driver, outputId) {
  await driver.click(`#history-item-${outputId} [aria-label="Open image details"]`)
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(VIEWER)})`, WAIT_MS, 'the viewer')
  await waitViewerImage(driver)
}

async function closeViewer(driver) {
  await driver.clickLabel('Close')
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(VIEWER)})`,
    WAIT_MS,
    'the viewer to close',
  )
}

function installBlurPreviewMock(driver) {
  return driver.evaluate(`(() => {
    if (window.__alphaBlurMock === true) return true
    const realFetch = window.fetch.bind(window)
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      if (url.includes('/api/tools/blur-preview')) {
        return Promise.resolve(new Response(JSON.stringify({ image: ${JSON.stringify(TRANSPARENT_PREVIEW_URL)} }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }))
      }
      return realFetch(input, init)
    }
    window.__alphaBlurMock = true
    return true
  })()`)
}

function chipSelector(fileName) {
  return `${PROMPT_CHIP}[title*="${fileName}"]`
}

/**
 * Waits for the dropped upload to land as a reference.
 * The mention menu lists references, so typing before that offers nothing to pick.
 */
async function waitImageReferences(driver, count) {
  await driver.waitFor(
    `window.__e2e.all('[data-image-references] [data-reference-id]').length >= ${String(count)}`,
    WAIT_MS,
    `${String(count)} image references`,
  )
}

/**
 * Inserts a reference chip through the mention menu.
 * The query stops at a space, so only the trigger is typed and the row is clicked.
 */
async function pickMention(driver, label) {
  await driver.focus(`${PROMPT_EDITOR} [aria-label="Prompt"]`)
  await driver.type('@')
  await driver.waitFor(
    `window.__e2e.exists('[role="menuitem"][aria-label="Choose ${label}"]')`,
    WAIT_MS,
    `the ${label} mention option`,
  )
  await driver.clickLabel(`Choose ${label}`)
}

async function assertChip(driver, fileName, shouldHaveChecker) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(chipSelector(fileName))})`,
    WAIT_MS,
    `the ${fileName} reference chip`,
  )

  await assertSurface(driver, `chip ${fileName}`, chipSelector(fileName), shouldHaveChecker)
}

async function seedOpaqueImage(context) {
  const record = await seedImage(context.server, `e2e opaque ${String(Date.now())}`, {
    aspectRatio: '16:9',
  })
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The opaque record has no saved output')
  }

  return { record, output }
}

async function checkerSurfacesCase(context) {
  const { driver, server } = context
  const alpha = await seedAlpha(context)
  const opaque = await seedOpaqueImage(context)
  const alphaUploadBytes = await alphaUpload()
  const opaqueUploadBytes = await opaqueUpload()

  await uploadFile({
    server,
    name: 'checker-alpha.png',
    type: 'image/png',
    bytes: alphaUploadBytes,
  })
  await uploadFile({
    server,
    name: 'checker-opaque.jpg',
    type: 'image/jpeg',
    bytes: opaqueUploadBytes,
  })

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')

  const alphaTile = `#history-item-${alpha.output.id}`
  const opaqueTile = `#history-item-${opaque.output.id}`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(alphaTile)}) && window.__e2e.exists(${JSON.stringify(opaqueTile)})`,
    WAIT_MS,
    'both history tiles',
  )
  await sleep(300)

  await assertSurface(driver, 'card alpha', alphaTile, true)
  await assertSurface(driver, 'card opaque', opaqueTile, false)

  await openAlphaViewer(driver, alpha.output.id)

  await assertSurface(driver, 'viewer alpha', '[role="dialog"] [data-zoom-content]', true)
  await assertSurface(
    driver,
    'version list row alpha',
    `[data-edit-version="${alpha.editedId}"] [data-version-thumb]`,
    true,
  )
  await assertSurface(
    driver,
    'version list row opaque',
    `[data-edit-version="${alpha.rootId}"] [data-version-thumb]`,
    false,
  )

  await selectVersion(driver, alpha.rootId)
  await assertSurface(
    driver,
    'viewer opaque',
    `[role="dialog"] [data-version-stage="${alpha.rootId}"]`,
    false,
  )

  await selectVersion(driver, alpha.editedId)
  await openTool(driver, 'Mask')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(STAGE)})`, WAIT_MS, 'the mask stage')
  await assertSurface(driver, 'mask editor alpha', STAGE_CONTENT, true)
  await closeTool(driver)

  await reopenViewer(driver, alpha.output.id, alpha.rootId)
  await openTool(driver, 'Mask')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(STAGE)})`, WAIT_MS, 'the mask stage')
  await dismissReplaceMaskConfirm(driver)
  await assertSurface(driver, 'mask editor opaque', STAGE_CONTENT, false)
  await closeTool(driver)

  await reopenViewer(driver, alpha.output.id, alpha.editedId)
  await openTool(driver, 'Clean up')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(STAGE)})`,
    WAIT_MS,
    'the clean up stage',
  )
  await dismissReplaceMaskConfirm(driver)
  await assertSurface(driver, 'clean up alpha', STAGE_CONTENT, true)
  await closeTool(driver)

  await installBlurPreviewMock(driver)
  await openTool(driver, 'Blur background')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(BLUR_PREVIEW)})`,
    WAIT_MS,
    'the blur preview',
  )
  await assertSurface(driver, 'blur preview alpha', BLUR_SURFACE, true)
  await closeTool(driver)

  await selectVersion(driver, alpha.rootId)
  await openTool(driver, 'Blur background')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(BLUR_PREVIEW)})`,
    WAIT_MS,
    'the blur preview',
  )
  await assertSurface(driver, 'blur preview opaque', BLUR_SURFACE, false)
  await closeTool(driver)

  await closeViewer(driver)

  // The mask tool made the prompt box mask primary, so clear it before references.
  const hasPromptMask = await driver.evaluate(`window.__e2e.exists('[aria-label="Remove mask"]')`)

  if (hasPromptMask) {
    await driver.clickLabel('Remove mask')
    await driver.waitFor(
      `!window.__e2e.exists('[aria-label="Remove mask"]')`,
      WAIT_MS,
      'the prompt mask to clear',
    )
  }

  await dropFile(driver, 'checker-alpha.png', 'image/png', alphaUploadBytes.toString('base64'))
  await waitImageReferences(driver, 1)
  await pickMention(driver, 'Image 1')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(chipSelector('checker-alpha.png'))})`,
    WAIT_MS,
    'the alpha reference chip',
  )
  await assertChip(driver, 'checker-alpha.png', true)

  await dropFile(driver, 'checker-opaque.jpg', 'image/jpeg', opaqueUploadBytes.toString('base64'))
  await waitImageReferences(driver, 2)
  await pickMention(driver, 'Image 2')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(chipSelector('checker-opaque.jpg'))})`,
    WAIT_MS,
    'the opaque reference chip',
  )
  await assertChip(driver, 'checker-opaque.jpg', false)

  const openedPicker = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return node.getAttribute('aria-label') === 'Add references' || node.innerText.trim().startsWith('Add references')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!openedPicker) {
    throw new Error('No add references control')
  }

  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Close picker"]')`,
    WAIT_MS,
    'the references picker',
  )
  await waitPickerSettled(driver)

  await assertSurface(
    driver,
    'picker checker-alpha.png',
    '[data-picker-tile]:has([aria-label="checker-alpha.png"])',
    true,
  )
  await assertSurface(
    driver,
    'picker checker-opaque.jpg',
    '[data-picker-tile]:has([aria-label="checker-opaque.jpg"])',
    false,
  )

  await driver.clickLabel('Close picker')
  await driver.waitFor(`!window.__e2e.exists('[data-picker-tile]')`, WAIT_MS, 'the picker to close')

  console.log(
    `# alpha surfaces card, viewer, version row, mask, clean up, blur preview, picker and chips at ${String(context.width)}`,
  )
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/history/**',
  'src/features/tools/**',
  'src/features/media-picker/**',
  'src/features/generator/**',
  'src/features/preview/**',
  'src/ui/AlphaChecker.tsx',
]

export const alphaSurfaceCases = [
  {
    name: 'alpha/checker-surfaces',
    run: checkerSurfacesCase,
  },
]
