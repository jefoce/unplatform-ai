import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import {
  clickWhenReady,
  gotoTab,
  openApp,
  resetLocal,
  setView,
  waitForToastsToClear,
} from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 120_000
const DPR_WAIT_MS = 15_000

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function version(params) {
  const { id, parentId, label, file, width, height, createdAt, durationSec } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt,
    status: 'completed',
    ...(durationSec === undefined ? {} : { durationSec }),
  }
}

async function solidPng(file, size, color) {
  await sharp({
    create: { width: size.width, height: size.height, channels: 3, background: color },
  })
    .png()
    .toFile(file)
}

async function seedImageStack(server) {
  const record = await seedImage(server, `e2e tool ref image ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const dir = path.join(server.storageRoot, 'edits', record.id)
  const ids = ['v1', 'v2', 'v3', 'v4', 'v5'].map(() => {
    return randomUUID()
  })
  const files = ids.map((id) => {
    return `${id}.png`
  })
  const colors = [
    { r: 20, g: 20, b: 20 },
    { r: 200, g: 0, b: 0 },
    { r: 0, g: 200, b: 0 },
    { r: 0, g: 0, b: 200 },
    { r: 200, g: 200, b: 0 },
  ]

  await fs.mkdir(dir, { recursive: true })

  for (let index = 1; index < ids.length; index += 1) {
    await solidPng(path.join(dir, files[index]), output, colors[index])
  }

  const labels = ['Original', 'Upscale 2x', 'Mask edit', 'Upscale 4x', 'Crop']
  const stack = {
    recordId: record.id,
    coverId: ids[4],
    versions: ids.map((id, index) => {
      return version({
        id,
        parentId: index === 0 ? null : ids[index - 1],
        label: labels[index],
        createdAt: `2026-01-01T00:00:0${String(index)}.000Z`,
        file: index === 0 ? `images/${output.file}` : `edits/${record.id}/${files[index]}`,
        width: output.width,
        height: output.height,
      })
    }),
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: ids[4] }),
  })

  return { record, outputId: output.id, selectedId: ids[2] }
}

async function seedVideoStack(server) {
  const record = await seedVideo(server, `e2e tool ref video ${String(Date.now())}`)
  const output = record.output

  if (output === undefined) {
    throw new Error('The seeded video has no saved output')
  }

  const source = path.join(server.storageRoot, 'videos', output.video)
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const ids = ['v1', 'v2', 'v3', 'v4', 'v5'].map(() => {
    return randomUUID()
  })
  const files = ids.map((id) => {
    return `${id}.mp4`
  })

  await fs.mkdir(dir, { recursive: true })

  for (let index = 1; index < ids.length; index += 1) {
    await fs.copyFile(source, path.join(dir, files[index]))
  }

  const labels = ['Original', 'Upscale 2x', 'Mask edit', 'Upscale 4x', 'Crop']
  const stack = {
    recordId: record.id,
    coverId: ids[4],
    versions: ids.map((id, index) => {
      return version({
        id,
        parentId: index === 0 ? null : ids[index - 1],
        label: labels[index],
        createdAt: `2026-01-01T00:00:0${String(index)}.000Z`,
        file: index === 0 ? `videos/${output.video}` : `edits/${record.id}/${files[index]}`,
        width: output.width ?? 1280,
        height: output.height ?? 720,
        durationSec: output.durationSec,
      })
    }),
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: ids[4] }),
  })

  return { record, selectedId: ids[2] }
}

async function mouseClickText(driver, text, scope = 'body') {
  const rect = await driver.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(scope)})
    if (root === null) return null
    const node = [...root.querySelectorAll('button')].find((entry) => {
      return (
        entry.getClientRects().length > 0 &&
        !entry.disabled &&
        entry.innerText.trim() === ${JSON.stringify(text)}
      )
    })
    if (node === undefined) return null
    const box = node.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })()`)

  if (rect === null) {
    throw new Error(`No ${text} button to click in ${scope}`)
  }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: rect.x,
    y: rect.y,
    button: 'left',
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: rect.x,
    y: rect.y,
    button: 'left',
    clickCount: 1,
  })
}

async function openTileViewer(driver, recordId, label) {
  const focused = await driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(`#history-item-${recordId} [aria-label="${label}"]`)})
    if (tile === null) return false
    tile.focus()
    return document.activeElement === tile
  })()`)

  if (!focused) {
    throw new Error(`No focusable ${label} tile for ${recordId}`)
  }

  await driver.pressKey('Enter')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
}

async function waitVersionStrip(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [aria-label="View V3 · Mask edit"]')`,
    WAIT_MS,
    'the V3 version strip',
  )
}

async function openToolPicker(driver, panel) {
  await clickWhenReady(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
}

async function pickTool(driver, tool) {
  // A just-opened picker row can move while the popover settles. Clicking the
  // row in place avoids a pointer that lands outside and silently closes it.
  await clickWhenReady(driver, `[data-tool-picker-row="${tool}"]`)
}

async function readToolInput(driver, panel) {
  const input = await driver.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(`${panel} [data-tool-bar-input]`)})
    if (root === null) return null
    const chip = root.querySelector('[aria-label^="Version "]')
    const thumb = root.querySelector('[data-tool-bar-input-thumb]')
    const title = root.querySelector('[data-tool-bar-input-title]')
    return {
      chip: chip === null ? null : chip.getAttribute('aria-label'),
      thumb: thumb === null ? null : thumb.getAttribute('src'),
      title: title === null ? null : title.innerText.trim(),
    }
  })()`)

  if (input === null) {
    throw new Error(`The ${panel} tool input is empty`)
  }

  return input
}

async function setDeviceScale(context, scale) {
  const { driver, width, height } = context

  await driver.setViewport(width, height, scale)
  await driver.waitFor(
    `window.devicePixelRatio === ${String(scale)}`,
    DPR_WAIT_MS,
    `the DPR ${String(scale)} viewport`,
  )
}

async function captureAtDpr2(context, name) {
  const { driver } = context

  await setDeviceScale(context, 2)
  await waitForToastsToClear(driver)

  const shot = await driver.captureScreenshot(name)

  console.log(`# screenshot ${shot}`)

  await setDeviceScale(context, 1)
}

async function selectV3(driver) {
  await waitVersionStrip(driver)
  await driver.click('[role="dialog"] [aria-label="View V3 · Mask edit"]')
  // A missed version click silently references the cover, so wait until the
  // strip marks V3 current before any Reference action reads the version.
  await driver.waitFor(
    `(() => {
      const open = document.querySelector('[role="dialog"] [aria-label="View V3 · Mask edit"]')
      const row = open === null ? null : open.closest('[data-edit-version]')
      return row !== null && row.getAttribute('data-edit-current') === 'true'
    })()`,
    WAIT_MS,
    'the V3 version to be current',
  )
}

async function waitReferenceReady(driver) {
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"] button')].some((button) => {
      return button.innerText.trim() === 'Reference' && !button.disabled
    })`,
    WAIT_MS,
    'the Reference button to enable',
  )
}

async function referenceImageFromViewer(driver, stack) {
  await openTileViewer(driver, stack.outputId, 'Open image details')
  await selectV3(driver)
  await waitReferenceReady(driver)
  await mouseClickText(driver, 'Reference', '[role="dialog"]')
  // The first reference already leaves a Version 3 chip, so the viewer closing
  // is the only proof this click applied before the read.
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the viewer to close after Reference',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-tool-bar-input] [aria-label^="Version 3"]')`,
    WAIT_MS,
    'the V3 tool input chip',
  )

  return readToolInput(driver, '[data-image-prompt-bar]')
}

async function referenceVideoFromViewer(driver, stack) {
  await openTileViewer(driver, stack.record.id, 'Open video details')
  await selectV3(driver)
  await waitReferenceReady(driver)
  await mouseClickText(driver, 'Reference', '[role="dialog"]')
  // The first reference already leaves a Version 3 chip, so the viewer closing
  // is the only proof this click applied before the read.
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the viewer to close after Reference',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode] [data-tool-bar-input] [aria-label^="Version 3"]')`,
    WAIT_MS,
    'the V3 tool input chip',
  )

  return readToolInput(driver, '[data-video-tool-mode]')
}

async function openVideoViewerAtV3(driver, stack) {
  await openTileViewer(driver, stack.record.id, 'Open video details')
  await selectV3(driver)
}

async function quietTabSwitch(driver, tab) {
  await driver.evaluate(`(() => {
    const url = new URL(window.location.href)
    if (${JSON.stringify(tab)} === 'video') {
      url.searchParams.delete('tab')
    } else {
      url.searchParams.set('tab', ${JSON.stringify(tab)})
    }
    window.history.replaceState(null, '', url.toString())
    window.dispatchEvent(new Event('unplatform-ai:workspace-tab'))
  })()`)

  const panel = tab === 'image' ? '[data-image-prompt-bar]' : '[data-generator-panel]'

  await driver.waitFor(
    `window.__e2e.exists('main[data-landmark="studio-main"]:not([hidden]) ${panel}')`,
    15_000,
    `the ${tab} tab`,
  )
}

async function imageTabCase(context, stacks) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [
    STORAGE_KEYS.imageDraft,
    STORAGE_KEYS.imageView,
    STORAGE_KEYS.workspaceTab,
  ])
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${stacks[0].outputId}')`,
    WAIT_MS,
    'the first image card',
  )

  await openToolPicker(driver, '[data-image-prompt-bar]')
  await pickTool(driver, 'upscale')
  await driver.pressKey('Escape')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image tool bar',
  )

  const first = await referenceImageFromViewer(driver, stacks[0])
  const second = await referenceImageFromViewer(driver, stacks[1])

  assert(first.chip?.startsWith('Version 3,'), `The first input chip is ${String(first.chip)}`)
  assert(second.chip?.startsWith('Version 3,'), `The second input chip is ${String(second.chip)}`)
  assert(
    first.thumb !== null && second.thumb !== null && first.thumb !== second.thumb,
    'The second reference did not replace the first tool input',
  )

  await captureAtDpr2(context, 'tool-reference-image')
}

async function videoTabCase(context, stacks) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [
    STORAGE_KEYS.videoDraft,
    STORAGE_KEYS.historyView,
    STORAGE_KEYS.workspaceTab,
  ])
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    15_000,
    'the video references box',
  )
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${stacks[0].record.id}')`,
    WAIT_MS,
    'the first video card',
  )

  await openToolPicker(driver, '[data-generator-panel]')
  await pickTool(driver, 'smooth_motion')
  await driver.pressKey('Escape')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    'the video tool bar',
  )

  const first = await referenceVideoFromViewer(driver, stacks[0])
  const second = await referenceVideoFromViewer(driver, stacks[1])

  assert(first.chip?.startsWith('Version 3,'), `The first input chip is ${String(first.chip)}`)
  assert(second.chip?.startsWith('Version 3,'), `The second input chip is ${String(second.chip)}`)
  assert(
    first.thumb !== null && second.thumb !== null && first.thumb !== second.thumb,
    'The second reference did not replace the first tool input',
  )

  await captureAtDpr2(context, 'tool-reference-video')
}

async function videoReferenceCase(context) {
  const { driver, server } = context
  const keep = new Set()

  for (const item of (await server.api('/api/generations')).items) {
    keep.add(item.id)
  }

  const stack = await seedVideoStack(server)

  try {
    await openApp(context)
    await resetLocal(driver, [
      STORAGE_KEYS.videoDraft,
      STORAGE_KEYS.historyView,
      STORAGE_KEYS.workspaceTab,
    ])
    await gotoTab(driver, 'Video')
    await driver.clickText('References')
    await driver.waitFor(
      `window.__e2e.exists('[data-references-box]')`,
      15_000,
      'the video references box',
    )
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${stack.record.id}')`,
      WAIT_MS,
      'the video card',
    )

    await openVideoViewerAtV3(driver, stack)
    await mouseClickText(driver, 'Reference', '[role="dialog"]')
    await driver.waitFor(
      `(() => {
        const box = document.querySelector('[data-references-box]')
        if (box === null) return false
        const hasVideo = box.querySelector('[data-reference-kind="video"]') !== null
        return hasVideo && box.innerText.includes('1/5')
      })()`,
      WAIT_MS,
      'the video 1/5 reference counter',
    )
    await captureAtDpr2(context, 'tool-video-reference-model')

    await openToolPicker(driver, '[data-generator-panel]')
    await pickTool(driver, 'smooth_motion')
    await driver.pressKey('Escape')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode]')`,
      WAIT_MS,
      'the video tool bar',
    )

    await openVideoViewerAtV3(driver, stack)
    await mouseClickText(driver, 'Reference', '[role="dialog"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode] [data-tool-bar-input] [aria-label^="Version 3"]')`,
      WAIT_MS,
      'the V3 video tool input',
    )
    await captureAtDpr2(context, 'tool-video-reference-tool')

    await gotoTab(driver, 'Image')
    await openToolPicker(driver, '[data-image-prompt-bar]')
    await pickTool(driver, 'upscale')
    await driver.pressKey('Escape')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
      WAIT_MS,
      'the image tool bar',
    )

    await gotoTab(driver, 'Video')
    await openVideoViewerAtV3(driver, stack)
    await quietTabSwitch(driver, 'image')
    await setDeviceScale(context, 2)
    await waitForToastsToClear(driver)
    await mouseClickText(driver, 'Reference', '[role="dialog"]')
    await driver.waitFor(
      `(() => {
        const toast = [...document.querySelectorAll('[data-sonner-toaster] [data-sonner-toast]')].find(
          (node) => {
            return node.innerText.includes('This tool takes images')
          },
        )
        if (toast === undefined) return false
        if (toast.getAttribute('data-removed') === 'true') return false
        const rect = toast.getBoundingClientRect()
        return getComputedStyle(toast).opacity === '1' && rect.width > 0 && rect.height > 0
      })()`,
      WAIT_MS,
      'the image tool rejection toast to be visible',
    )
    const shot = await driver.captureScreenshot('tool-video-reference-reject')

    console.log(`# screenshot ${shot}`)

    await setDeviceScale(context, 1)
    await waitForToastsToClear(driver)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the video viewer to stay open after rejection',
    )
    await driver.waitFor(
      `document.querySelector('[data-video-tool-mode] [data-tool-bar-input] [aria-label^="Version 3"]') !== null`,
      WAIT_MS,
      'the V3 video tool input to stay selected after rejection',
    )
    await driver.waitFor(
      `(() => {
        const bar = document.querySelector('[data-image-prompt-bar][data-tool-mode="upscale"]')
        if (bar === null) return false
        const input = bar.querySelector('[data-tool-bar-input]')
        return (
          input !== null &&
          input.innerText.includes('Add one image') &&
          bar.querySelector('[aria-label^="Version "]') === null
        )
      })()`,
      WAIT_MS,
      'the image tool input to stay empty after rejection',
    )
  } finally {
    await driver.send('Emulation.clearDeviceMetricsOverride').catch(() => null)

    for (const item of (await server.api('/api/generations')).items) {
      if (keep.has(item.id)) {
        continue
      }

      await server.api(`/api/generations/${item.id}`, { method: 'DELETE' }).catch(() => null)
    }
  }

  console.log('video reference routing passed')
}

async function toolReferenceCase(context) {
  const { server } = context
  const keep = new Set()

  const images = await server.api('/api/images')
  const videos = await server.api('/api/generations')

  for (const item of images.items) {
    keep.add(item.id)
  }

  for (const item of videos.items) {
    keep.add(item.id)
  }

  const imageStacks = [await seedImageStack(server), await seedImageStack(server)]
  const videoStacks = [await seedVideoStack(server), await seedVideoStack(server)]

  try {
    await imageTabCase(context, imageStacks)
    await videoTabCase(context, videoStacks)
  } finally {
    await context.driver.send('Emulation.clearDeviceMetricsOverride').catch(() => null)

    for (const item of (await server.api('/api/images')).items) {
      if (keep.has(item.id)) {
        continue
      }

      await server.api(`/api/images/${item.id}`, { method: 'DELETE' }).catch(() => null)
    }

    for (const item of (await server.api('/api/generations')).items) {
      if (keep.has(item.id)) {
        continue
      }

      await server.api(`/api/generations/${item.id}`, { method: 'DELETE' }).catch(() => null)
    }
  }

  console.log('tool reference routing passed')
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/panel/video-tool-mode-store.ts',
  'src/features/generator/reference-rules.ts',
  'src/features/history/actions/**',
  'src/features/history/selection/**',
  'src/features/image-generator/add-reference-to-active-bar.ts',
  'src/features/media-picker/tool-input/tool-input-picker.ts',
  'src/features/shared/tool-mode-store.ts',
  'src/features/viewers/ViewerUseButton.tsx',
]

export const toolReferenceCases = [
  {
    name: 'references/tool-reference',
    run: toolReferenceCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
  {
    name: 'references/video-reference',
    run: videoReferenceCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
