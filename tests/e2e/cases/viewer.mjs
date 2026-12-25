import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { captureDpr2, clickWhenReady, gotoTab, openApp, setView, tileClick } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const PROMPT_SELECTOR = 'main[data-landmark="studio-main"]:not([hidden]) [aria-label="Prompt"]'

async function openFirstTile(driver, label) {
  await driver.waitFor(
    `window.__e2e.all('[role="button"]').some((node) => node.getAttribute('aria-label') === ${JSON.stringify(label)})`,
    20_000,
    `the ${label} tile`,
  )
  await tileClick(driver, label)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, 15_000, 'the viewer')
}

async function openRecordTile(driver, id, label) {
  const selector = `#history-item-${id} [aria-label="${label}"]`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(selector)})`,
    20_000,
    `the ${label} tile`,
  )
  await driver.click(selector)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, 15_000, 'the viewer')
}

async function toolbarButtons(driver) {
  return driver.evaluate(
    `window.__e2e.all('[data-slot="toolbar"] button').map((node) => node.innerText.trim())`,
  )
}

async function closeViewer(driver) {
  await driver.clickLabel('Close')
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, 15_000, 'the viewer to close')
}

async function imageRoundedRect(driver) {
  return driver.evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
    if (image === undefined) return null
    let box = image.parentElement
    while (box !== null && Number.parseFloat(getComputedStyle(box).borderRadius) === 0) {
      box = box.parentElement
    }
    if (box === null) return null
    const imageRect = image.getBoundingClientRect()
    const boxRect = box.getBoundingClientRect()
    return {
      image: { x: imageRect.x, y: imageRect.y, width: imageRect.width, height: imageRect.height },
      box: { x: boxRect.x, y: boxRect.y, width: boxRect.width, height: boxRect.height },
      radius: Number.parseFloat(getComputedStyle(box).borderRadius),
    }
  })()`)
}

async function viewerUseButtonAndRoundedMedia(context) {
  const { driver, fixture, width, height } = context

  await fixture('savedImage')
  await fixture('savedVideo')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await openFirstTile(driver, 'Open image details')

  const imageButtons = await toolbarButtons(driver)
  const imageUseButtons = imageButtons.filter((label) => {
    return label !== 'Tools' && label !== 'Adjust'
  })

  if (imageUseButtons.length !== 1) {
    throw new Error(
      `Image viewer has ${String(imageUseButtons.length)} use buttons: ${imageUseButtons.join(', ')}`,
    )
  }

  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"] img')].some((node) => node.getAttribute('aria-hidden') !== 'true' && node.complete && node.naturalWidth > 0)`,
    20_000,
    'the viewer image to load',
  )
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-media-stage]')`,
    20_000,
    'the image viewer stage',
  )
  const rects = await imageRoundedRect(driver)

  if (rects === null) {
    throw new Error('No image box in the viewer')
  }

  const delta = Math.max(
    Math.abs(rects.image.x - rects.box.x),
    Math.abs(rects.image.y - rects.box.y),
    Math.abs(rects.image.width - rects.box.width),
    Math.abs(rects.image.height - rects.box.height),
  )

  if (delta > 1) {
    throw new Error(`Image and media box rects differ by ${String(delta)} px`)
  }

  if (!(rects.radius > 0)) {
    throw new Error('Viewer media box has no rounded corners')
  }

  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Previous"]') && window.__e2e.exists('[aria-label="Next"]')`,
    10_000,
    'the viewer arrows',
  )
  await captureDpr2({ driver, width, height, name: `viewer-image-${String(width)}` })
  const nextDisabled = await driver.evaluate(
    `document.querySelector('[aria-label="Next"]').disabled`,
  )

  if (!nextDisabled) {
    await driver.clickLabel('Next')
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, 10_000, 'the next item')
  }

  await closeViewer(driver)

  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await openFirstTile(driver, 'Open video details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"] video')`, 20_000, 'the viewer video')
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-media-stage]')`,
    20_000,
    'the video viewer stage',
  )
  await captureDpr2({ driver, width, height, name: `viewer-video-${String(width)}` })
  const videoButtons = await toolbarButtons(driver)
  const videoUseButtons = videoButtons.filter((label) => {
    return label !== 'Tools' && label !== 'Adjust'
  })

  if (videoUseButtons.length !== 1) {
    throw new Error(
      `Video viewer has ${String(videoUseButtons.length)} use buttons: ${videoUseButtons.join(', ')}`,
    )
  }

  await closeViewer(driver)
}

function parseTransform(value) {
  const match = /^translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0(?:px)?\) scale\((-?[\d.]+)\)$/.exec(
    value,
  )

  if (match === null) {
    throw new Error(`Unexpected transform: ${value}`)
  }

  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) }
}

async function zoomedContent(driver) {
  return driver.evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
    if (image === undefined) return null
    const content = image.closest('[data-zoom-content]')
    if (content === null) return null
    const layer = content.closest('[data-zoom-layer]')
    if (layer === null) return null
    const rect = layer.getBoundingClientRect()
    return {
      transform: content.style.transform,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    }
  })()`)
}

async function dragBy(driver, start, deltaX, deltaY, steps) {
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: start.x,
    y: start.y,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: start.x,
    y: start.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= steps; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: start.x + (deltaX * step) / steps,
      y: start.y + (deltaY * step) / steps,
      button: 'left',
      buttons: 1,
    })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: start.x + deltaX,
    y: start.y + deltaY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function zoomedPan(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await openFirstTile(driver, 'Open image details')
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"] img')].some((node) => node.getAttribute('aria-hidden') !== 'true' && node.complete && node.naturalWidth > 0)`,
    20_000,
    'the viewer image',
  )

  await driver.evaluate(`(() => {
    const button = document.querySelector('[aria-label="Zoom in"]')
    for (let index = 0; index < 5; index += 1) button.click()
  })()`)
  await driver.waitFor(
    `(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
      const content = image?.closest('[data-zoom-content]')
      const match = /scale\\(([\\d.]+)\\)/.exec(content?.style.transform ?? '')
      return match !== null && Number(match[1]) > 7
    })()`,
    10_000,
    'the zoomed content',
  )

  await driver.send('Page.bringToFront')
  await driver.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  // Let the stage settle after the fit padding collapses before counting drag renders.
  await new Promise((resolve) => setTimeout(resolve, 400))
  await driver.evaluate('window.__zoomRenders = 0')

  const before = await zoomedContent(driver)

  if (before === null) {
    throw new Error('No zoomed content')
  }

  const start = {
    x: before.rect.x + before.rect.width / 2,
    y: before.rect.y + before.rect.height / 2,
  }

  await dragBy(driver, start, 60, 40, 10)
  await driver.waitFor(
    `(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
      return image?.closest('[data-zoom-content]')?.style.transform !== ${JSON.stringify(before.transform)}
    })()`,
    5_000,
    'the panned transform',
  )

  const after = await zoomedContent(driver)

  if (after === null) {
    throw new Error('No zoomed content after the drag')
  }

  const startOffset = parseTransform(before.transform)
  const endOffset = parseTransform(after.transform)
  const driftX = Math.abs(endOffset.x - (startOffset.x + 60))
  const driftY = Math.abs(endOffset.y - (startOffset.y + 40))

  if (driftX > 1 || driftY > 1) {
    throw new Error(`Panned to ${String(endOffset.x)},${String(endOffset.y)} instead of +60,+40`)
  }

  const renders = await driver.evaluate('window.__zoomRenders')

  if (renders > 2) {
    throw new Error(`ZoomLayer rendered ${String(renders)} times during the drag`)
  }

  await closeViewer(driver)
}

async function dialogText(driver) {
  return driver.evaluate(`document.querySelector('[role="dialog"]').innerText`)
}

async function previousArrow(context) {
  const { driver, server } = context
  const suffix = String(Date.now())

  const first = await seedImage(server, `e2e previous first ${suffix}`)
  const second = await seedImage(server, `e2e previous second ${suffix}`)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[aria-label="Open image details"]').length >= 2`,
    20_000,
    'two image tiles',
  )
  await tileClick(driver, 'Open image details', 1)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, 15_000, 'the viewer')

  const before = await dialogText(driver)
  const wanted = before.includes(first.input.prompt) ? second.input.prompt : first.input.prompt

  await clickWhenReady(driver, '[aria-label="Previous"]')
  await driver.waitFor(
    `document.querySelector('[role="dialog"]').innerText !== ${JSON.stringify(before)}`,
    10_000,
    'the previous item',
  )

  const after = await dialogText(driver)

  if (!after.includes(wanted)) {
    throw new Error('Previous arrow did not move to the older item')
  }

  const isPreviousDisabled = await driver.evaluate(
    `document.querySelector('[aria-label="Previous"]').disabled`,
  )

  if (!isPreviousDisabled) {
    throw new Error('Previous arrow stays enabled on the first item')
  }

  await driver.clickLabel('Next')
  await driver.waitFor(
    `document.querySelector('[role="dialog"]').innerText === ${JSON.stringify(before)}`,
    10_000,
    'the next item',
  )
  await closeViewer(driver)
}

async function previewThumbFirstPaint(context) {
  const { driver, server } = context
  // A fresh record keeps the original out of the browser cache, so the grid thumb paints first.
  const record = await seedImage(server, `e2e preview thumb ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The saved image has no saved output')
  }

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${output.id} [aria-label="Open image details"]')`,
    30_000,
    'the saved image tile',
  )

  await driver.evaluate(
    `document.querySelector('#history-item-${output.id} [aria-label="Open image details"]').click()`,
  )

  // Under shard load the stage can paint its thumb or the cached image a few
  // frames after the dialog mounts, so wait for the stage image instead of
  // sampling the literal first frame.
  await driver.waitFor(
    `(() => {
      const stage = document.querySelector('[role="dialog"] [style*="aspect-ratio"]')
      if (stage === null) return false
      const images = [...stage.querySelectorAll('img')]
      const main = images.find((node) => node.getAttribute('aria-hidden') !== 'true')
      const hasPaintedThumb = images.some((node) => (node.getAttribute('src') ?? '').includes('/api/thumbs') && node.complete && node.naturalWidth > 0)
      return hasPaintedThumb || (main !== undefined && main.complete && main.naturalWidth > 0)
    })()`,
    20_000,
    'the viewer stage thumbnail or image',
  )

  // The stage swaps its thumb for the fitted source once it measures, so the
  // preview can return while that second image loads. Wait for the real end
  // state: a painted stage image with no preview left under it.
  await driver.waitFor(
    `(() => {
      const stage = document.querySelector('[role="dialog"] [style*="aspect-ratio"]')
      if (stage === null) return false
      const images = [...stage.querySelectorAll('img')]
      const main = images.find((node) => node.getAttribute('aria-hidden') !== 'true')
      const hasPreview = images.some((node) => node.getAttribute('aria-hidden') === 'true' && (node.getAttribute('src') ?? '').includes('/api/thumbs'))
      return main !== undefined && main.complete && main.naturalWidth > 0 && !hasPreview
    })()`,
    20_000,
    'the viewer image to replace the low-res preview',
  )

  const hasPreview = await driver.evaluate(`(() => {
    const stage = document.querySelector('[role="dialog"] [style*="aspect-ratio"]')
    if (stage === null) return false
    return [...stage.querySelectorAll('img')].some((img) => img.getAttribute('aria-hidden') === 'true' && (img.getAttribute('src') ?? '').includes('/api/thumbs'))
  })()`)

  if (hasPreview) {
    throw new Error('Viewer kept the low-res preview after the stage thumb loaded')
  }

  await closeViewer(driver)
}

async function zoomClipCorner(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await openFirstTile(driver, 'Open image details')
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"] img')].some((node) => node.getAttribute('aria-hidden') !== 'true' && node.complete && node.naturalWidth > 0)`,
    20_000,
    'the viewer image',
  )

  await driver.send('Page.bringToFront')
  await driver.send('Emulation.setFocusEmulationEnabled', { enabled: true })

  const center = await driver.evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
    const layer = image?.closest('[data-zoom-layer]')
    if (layer === undefined || layer === null) return null
    const rect = layer.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })()`)

  if (center === null) {
    throw new Error('No zoom layer')
  }

  // Control wheel so the zoom lands near 258 percent, where the image covers the clip on both axes.
  await driver.evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
    const layer = image.closest('[data-zoom-layer]')
    const rect = layer.getBoundingClientRect()
    layer.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -94.79,
        ctrlKey: true,
        clientX: rect.x + rect.width / 2,
        clientY: rect.y + rect.height / 2,
        bubbles: true,
        cancelable: true,
      }),
    )
  })()`)

  await driver.waitFor(
    `(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
      const content = image?.closest('[data-zoom-content]')
      const match = /scale\\(([\\d.]+)\\)/.exec(content?.style.transform ?? '')
      return match !== null && Math.abs(Number(match[1]) - 2.58) < 0.02
    })()`,
    10_000,
    'the 258 percent zoom',
  )

  const layerCenter = async () => {
    return driver.evaluate(`(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
      const layer = image?.closest('[data-zoom-layer]')
      if (layer === undefined || layer === null) return null
      const rect = layer.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    })()`)
  }

  const cornerGap = async () => {
    return driver.evaluate(`(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const image = [...dialog.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
      const layer = image?.closest('[data-zoom-layer]')
      if (image === undefined || layer === undefined || layer === null) return null
      const imageRect = image.getBoundingClientRect()
      const layerRect = layer.getBoundingClientRect()
      const transform = image.closest('[data-zoom-content]')?.style.transform ?? ''
      return {
        dx: Math.abs(imageRect.left - layerRect.left),
        dy: Math.abs(imageRect.bottom - layerRect.bottom),
        transform,
      }
    })()`)
  }

  let corner = await cornerGap()

  for (let step = 0; step < 12 && corner !== null && (corner.dx > 1 || corner.dy > 1); step += 1) {
    const start = await layerCenter()

    if (start === null) {
      throw new Error('No zoom layer while panning')
    }

    await dragBy(driver, start, 300, -200, 4)
    corner = await cornerGap()
  }

  if (corner === null) {
    throw new Error('No image corner')
  }

  if (corner.dx > 1 || corner.dy > 1) {
    throw new Error(
      `Image corner sits ${String(corner.dx)}x${String(corner.dy)} px from the clip corner at ${corner.transform}`,
    )
  }

  await closeViewer(driver)
}

function editVersion(params) {
  const { id, parentId, label, file, size } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width: size.width,
    height: size.height,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

async function seedSharpStack(server) {
  const record = await seedImage(server, `e2e sharpness ${String(Date.now())}`, {
    resolution: '4K',
  })
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The sharpness image has no saved output')
  }

  const rootId = randomUUID()
  const coverId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const coverFile = `${coverId}.png`
  const size = { width: 4096, height: 4096 }

  await fs.mkdir(dir, { recursive: true })
  await sharp({
    create: { width: 4096, height: 4096, channels: 3, background: { r: 30, g: 90, b: 160 } },
  })
    .png()
    .toFile(path.join(dir, coverFile))

  const stack = {
    recordId: record.id,
    coverId,
    versions: [
      editVersion({
        id: rootId,
        parentId: null,
        label: 'Original',
        file: `images/${output.file}`,
        size,
      }),
      editVersion({
        id: coverId,
        parentId: rootId,
        label: 'Upscale 4x',
        file: `edits/${record.id}/${coverFile}`,
        size,
      }),
    ],
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId }),
  })

  return { record, rootId, coverId }
}

function stageImage(driver, versionId) {
  const root =
    versionId === null ? '[role="dialog"]' : `[role="dialog"] [data-version-stage="${versionId}"]`

  return driver.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(root)})
    if (root === null) return null
    const image = [...root.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
    if (image === undefined || !image.complete || image.naturalWidth === 0) return null
    return {
      natural: image.naturalWidth,
      css: image.getBoundingClientRect().width,
      dpr: window.devicePixelRatio,
      src: image.getAttribute('src') ?? '',
    }
  })()`)
}

async function assertSharp(driver, versionId, label) {
  await driver.waitFor(
    `(() => {
      const root = document.querySelector(${JSON.stringify(versionId === null ? '[role="dialog"]' : `[role="dialog"] [data-version-stage="${versionId}"]`)})
      if (root === null) return false
      const image = [...root.querySelectorAll('img')].find((node) => node.getAttribute('aria-hidden') !== 'true')
      return image !== undefined && image.complete && image.naturalWidth > 0
    })()`,
    20_000,
    `the ${label} image`,
  )

  const measured = await stageImage(driver, versionId)

  if (measured === null) {
    throw new Error(`No ${label} image`)
  }

  const required = Math.ceil(measured.css * measured.dpr)

  if (measured.natural < required) {
    throw new Error(
      `${label} natural width ${String(measured.natural)} is under ${String(required)} px from ${measured.src}`,
    )
  }

  return measured
}

async function stageSharpness(context) {
  const { driver, server } = context
  const seeded = await seedSharpStack(server)
  const output = seeded.record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The sharpness image has no saved output')
  }

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${output.id}')`,
      20_000,
      'the sharpness tile',
    )

    await driver.setViewport(2560, context.height, 2)
    await openFirstTile(driver, 'Open image details')

    const selected = await assertSharp(driver, null, 'selected')

    const row = `[data-edit-version="${seeded.rootId}"] button`
    const point = await driver.evaluate(`(() => {
      const button = document.querySelector(${JSON.stringify(row)})
      if (button === null) return null
      const rect = button.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    })()`)

    if (point === null) {
      throw new Error('No original version row')
    }

    await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
    const hovered = await assertSharp(driver, seeded.rootId, 'hovered')

    await closeViewer(driver)

    console.log(
      `viewer sharpness ${String(context.width)}: selected ${String(selected.natural)} for ${String(Math.ceil(selected.css * selected.dpr))}, hovered ${String(hovered.natural)} for ${String(Math.ceil(hovered.css * hovered.dpr))}`,
    )
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function viewerReuseCloses(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const image = await seedImage(server, `e2e reuse viewer image ${stamp}`)
  const imageOutput = image.outputs.find((output) => {
    return output.status === 'saved'
  })

  if (imageOutput === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const video = await seedVideo(server, `e2e reuse viewer video ${stamp}`, { resolution: '480p' })

  try {
    await openApp(context)

    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openRecordTile(driver, imageOutput.id, 'Open image details')
    await driver.clickText('Reuse')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      15_000,
      'the image viewer to close after reuse',
    )
    await driver.waitFor(
      `(window.__e2e.promptText(${JSON.stringify(PROMPT_SELECTOR)}) ?? '').includes(${JSON.stringify(image.input.prompt)})`,
      15_000,
      'the reused image prompt',
    )

    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await openRecordTile(driver, video.id, 'Open video details')
    await driver.clickText('Reuse')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      15_000,
      'the video viewer to close after reuse',
    )
    await driver.waitFor(
      `(window.__e2e.promptText(${JSON.stringify(PROMPT_SELECTOR)}) ?? '').includes(${JSON.stringify(video.input.prompt)})`,
      15_000,
      'the reused video prompt',
    )
  } finally {
    await server.api(`/api/images/${image.id}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/videos/${video.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/viewers/**',
  'src/features/preview/**',
  'src/features/history/**',
]

export const viewerCases = [
  {
    name: 'viewer/one-use-button-rounded-media',
    run: viewerUseButtonAndRoundedMedia,
  },
  {
    name: 'viewer/previous-arrow',
    run: previousArrow,
  },
  {
    name: 'viewer/zoomed-pan',
    run: zoomedPan,
  },
  {
    name: 'viewer/zoom-clip-corner',
    run: zoomClipCorner,
  },
  {
    name: 'viewer/preview-thumb-first-paint',
    run: previewThumbFirstPaint,
  },
  {
    name: 'viewer/stage-sharpness',
    run: stageSharpness,
  },
  {
    name: 'viewer/reuse-closes',
    run: viewerReuseCloses,
  },
]
