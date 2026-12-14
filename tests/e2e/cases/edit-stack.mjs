import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import {
  assertReasonOnHoverAndFocus,
  doubleClick,
  gotoTab,
  MASK_EDIT_REASON,
  openApp,
  readSelection,
  resetLocal,
  setView,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 20_000
// Two 20 s export reads plus the downloads must fit before the toast dump.
const EXPORT_WAIT_MS = 50_000

/**
 * Records each sonner toast text as it mounts.
 * A live text poll can miss a short toast while the renderer is busy.
 */
async function recordToasts(driver) {
  await driver.evaluate(`(() => {
    window.__e2eToasts = []
    const record = () => {
      for (const node of document.querySelectorAll('[data-sonner-toast]')) {
        const text = (node.textContent ?? '').trim()
        if (text !== '' && window.__e2eToasts.indexOf(text) === -1) {
          window.__e2eToasts.push(text)
        }
      }
    }
    window.__e2eToastObserver = new MutationObserver(record)
    window.__e2eToastObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    })
  })()`)
}

function createdAtOf(minute) {
  return new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()
}

function version(params) {
  const { id, parentId, label, file, width, height, hasAlpha = false, createdAt } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width,
    height,
    hasAlpha,
    label,
    createdAt,
    status: 'completed',
  }
}

async function solidPng(file, size, color) {
  await sharp({
    create: { width: size.width, height: size.height, channels: 3, background: color },
  })
    .png()
    .toFile(file)
}

async function seedStack(server) {
  const record = await seedImage(server, `e2e edit stack ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const rootId = randomUUID()
  const secondId = randomUUID()
  const thirdId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const secondFile = `${secondId}.png`
  const thirdFile = `${thirdId}.png`
  const secondSize = { width: output.width * 2, height: output.height * 2 }

  await fs.mkdir(dir, { recursive: true })
  await solidPng(path.join(dir, secondFile), secondSize, { r: 255, g: 0, b: 0 })
  await solidPng(path.join(dir, thirdFile), output, { r: 0, g: 0, b: 255 })

  const stack = {
    recordId: record.id,
    coverId: secondId,
    versions: [
      version({
        id: rootId,
        parentId: null,
        label: 'Original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        createdAt: createdAtOf(0),
      }),
      version({
        id: secondId,
        parentId: rootId,
        label: 'Upscale 4x',
        file: `edits/${record.id}/${secondFile}`,
        width: secondSize.width,
        height: secondSize.height,
        createdAt: createdAtOf(1),
      }),
      version({
        id: thirdId,
        parentId: secondId,
        label: 'Mask edit',
        file: `edits/${record.id}/${thirdFile}`,
        width: output.width,
        height: output.height,
        hasAlpha: true,
        createdAt: createdAtOf(2),
      }),
    ],
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))

  // PATCH writes the summary onto the record so the feed shows the badge.
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: secondId }),
  })

  return { record, output, rootId, secondId, thirdId, secondSize }
}

const TOOL_POLL_MS = 250

async function captureBlurFocusBand(context, tile) {
  const { driver } = context

  await driver.mouseClick(`${tile} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')

  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
  await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === 'Blur background'
    })
    if (item === undefined) return false
    item.click()
    return true
  })()`)
  await driver.waitFor(`window.__e2e.exists('[data-blur-panel]')`, WAIT_MS, 'the Blur panel')
  await driver.waitFor(`window.__e2e.exists('[data-blur-preview]')`, WAIT_MS, 'the blur preview')

  const box = await driver.evaluate(`(() => {
    const slider = [...document.querySelectorAll('[data-blur-panel] [role="slider"]')].find((node) => {
      return node.getAttribute('aria-label') === 'Focus'
    })
    if (slider === undefined) return null
    const rect = slider.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })()`)

  if (box === null) {
    throw new Error('No Focus slider to drag')
  }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    button: 'left',
    buttons: 1,
    clickCount: 1,
    x: box.x,
    y: box.y,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    button: 'left',
    buttons: 1,
    x: box.x + 40,
    y: box.y,
  })
  await driver.waitFor(
    `window.__e2e.exists('[data-blur-focus-band]')`,
    WAIT_MS,
    'the blur focus band',
  )

  const file = await driver.captureScreenshot('blur-focus-band')
  console.log(`# screenshot ${file}`)

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    button: 'left',
    buttons: 0,
    x: box.x + 40,
    y: box.y,
  })
}

async function runToolOnVersion(server, seeded) {
  const tool = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'remove_background',
      engine: 'builtin',
      source: { recordKind: 'image', recordId: seeded.record.id, outputId: seeded.output.id },
      fromVersionId: seeded.secondId,
      inputs: { edge: 'soft' },
    }),
  })
  const deadline = Date.now() + WAIT_MS
  let current = tool

  while (current.status !== 'completed' && current.status !== 'failed') {
    if (Date.now() > deadline) {
      throw new Error(`The tool did not finish: ${JSON.stringify(current)}`)
    }

    await new Promise((resolve) => {
      setTimeout(resolve, TOOL_POLL_MS)
    })

    current = await server.api(`/api/tools/${tool.id}`)
  }

  if (current.status !== 'completed') {
    throw new Error(`The tool failed: ${JSON.stringify(current)}`)
  }

  return tool.id
}

async function assertToolInputSize(server, seeded) {
  const toolId = await runToolOnVersion(server, seeded)
  const stack = await server.api(`/api/edits/${seeded.record.id}`)
  const version = stack.versions.find((entry) => {
    return entry.toolId === toolId
  })

  if (version === undefined) {
    throw new Error('The tool wrote no version')
  }

  if (version.width !== seeded.secondSize.width || version.height !== seeded.secondSize.height) {
    throw new Error(
      `The tool input size ${String(version.width)}x${String(version.height)} is not V2 ${String(seeded.secondSize.width)}x${String(seeded.secondSize.height)}`,
    )
  }

  if (version.parentId !== seeded.secondId) {
    throw new Error(`The tool parent is ${String(version.parentId)}, not V2`)
  }
}

async function confirmVersionDelete(driver) {
  const hasConfirm = `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes('Delete version?'))`

  await driver.waitFor(hasConfirm, WAIT_MS, 'the version delete confirm')

  const clicked = await driver.evaluate(`(() => {
    const dialog = window.__e2e.all('[role="dialog"]').find((node) => node.innerText.includes('Delete version?'))
    const button = dialog === undefined ? undefined : [...dialog.querySelectorAll('button')].find((node) => node.innerText.trim() === 'Delete')
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The version delete confirm has no Delete button')
  }

  await driver.waitFor(`!${hasConfirm}`, WAIT_MS, 'the delete confirm to close')
}

async function deleteVersionTwice(context) {
  const { driver, server } = context
  const seeded = await seedStack(server)
  const tile = `#history-item-${seeded.output.id}`

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the edited image tile')
    await driver.mouseClick(`${tile} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-strip]')`,
      WAIT_MS,
      'the version strip',
    )

    await doubleClick(driver, `[role="dialog"] [data-edit-version="${seeded.secondId}"]`)

    const selected = await readSelection(driver)

    if (selected !== '') {
      throw new Error(`Double click on the version row selected text: ${JSON.stringify(selected)}`)
    }

    await driver.mouseClick(
      `[role="dialog"] [data-edit-version="${seeded.secondId}"] button[aria-label^="Delete "]`,
    )
    await confirmVersionDelete(driver)

    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"] [data-edit-version="${seeded.secondId}"]')`,
      WAIT_MS,
      'the first version to go',
    )

    await driver.mouseClick(
      `[role="dialog"] [data-edit-version="${seeded.thirdId}"] button[aria-label^="Delete "]`,
    )
    await confirmVersionDelete(driver)

    console.log('delete-version-twice: the confirm showed for both deletes')
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function editStack(context) {
  const { driver, server, width } = context
  const seeded = await seedStack(server)
  const tile = `#history-item-${seeded.output.id}`
  const downloadDir = path.join(server.storageRoot, 'e2e-downloads')

  // An unsolicited save prompt blocks the page while the three export
  // downloads run, so the toast wait never sees its own evaluate.
  await fs.mkdir(downloadDir, { recursive: true })
  await driver.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: downloadDir,
    eventsEnabled: false,
  })

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the edited image tile')

    await driver.waitFor(
      `(document.querySelector('${tile} [data-edit-badge]')?.innerText.trim() ?? '') === '3'`,
      WAIT_MS,
      'the edit badge count',
    )

    await driver.mouseClick(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the details dialog')
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-strip]')`,
      WAIT_MS,
      'the version strip',
    )

    // Park the pointer away from the strip so the check proves rest state visibility.
    await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })

    const typeScale = await driver.evaluate(`(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const read = (selector) => {
        const node = dialog.querySelector(selector)
        if (node === null) return null
        const style = getComputedStyle(node)
        return {
          fontSize: Number.parseFloat(style.fontSize),
          lineHeight: Number.parseFloat(style.lineHeight),
          color: style.color,
        }
      }
      return {
        title: read('[data-version-label]'),
        origin: read('[data-version-from]'),
        size: read('[data-version-size]'),
      }
    })()`)

    for (const part of ['title', 'origin', 'size']) {
      if (typeScale[part] === null) {
        throw new Error(`The version ${part} is missing ${JSON.stringify(typeScale)}`)
      }
    }

    const expectedType = {
      title: { fontSize: 12, lineHeight: 18 },
      origin: { fontSize: 10, lineHeight: 14 },
      size: { fontSize: 10, lineHeight: 14 },
    }

    for (const [part, expected] of Object.entries(expectedType)) {
      const actual = typeScale[part]
      if (actual.fontSize !== expected.fontSize || actual.lineHeight !== expected.lineHeight) {
        throw new Error(
          `The version ${part} type is ${JSON.stringify(actual)} not ${JSON.stringify(expected)}`,
        )
      }
    }

    if (typeScale.origin.color !== typeScale.size.color) {
      throw new Error(`The version origin and size differ in colour ${JSON.stringify(typeScale)}`)
    }

    if (typeScale.title.color === typeScale.origin.color) {
      throw new Error(`The version title and origin share one colour ${JSON.stringify(typeScale)}`)
    }

    console.log(
      `type-scale: title ${JSON.stringify(typeScale.title)} origin ${JSON.stringify(typeScale.origin)} size ${JSON.stringify(typeScale.size)}`,
    )

    const thumbs = await driver.evaluate(`(() => {
      return window.__e2e.all('[role="dialog"] [data-version-thumb]').map((node) => {
        const style = getComputedStyle(node)
        const rect = node.getBoundingClientRect()
        return {
          opacity: Number(style.opacity),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        }
      })
    })()`)

    if (thumbs.length !== 3) {
      throw new Error(`Expected 3 version thumbs, found ${String(thumbs.length)}`)
    }

    const hiddenThumbs = thumbs.filter((thumb) => {
      return thumb.opacity < 1 || thumb.width === 0 || thumb.height === 0
    })

    if (hiddenThumbs.length > 0) {
      throw new Error(`Version thumbs hidden without hover: ${JSON.stringify(hiddenThumbs)}`)
    }

    const rowHeights = await driver.evaluate(`(() => {
      return window.__e2e
        .all('[role="dialog"] [data-edit-version]')
        .map((node) => Math.round(node.getBoundingClientRect().height))
    })()`)

    if (rowHeights.some((height) => height > 40)) {
      throw new Error(`Version row taller than 40px: ${JSON.stringify(rowHeights)}`)
    }

    const coverState = await driver.evaluate(`(() => {
      const stateOf = (id) => {
        const button = document.querySelector(
          '[role="dialog"] [data-edit-version="' + id + '"] button[aria-label$=" as cover"]',
        )
        return {
          pressed: button?.getAttribute('aria-pressed') === 'true',
          accent: button?.className.includes('text-accent') === true,
        }
      }
      const label = document.querySelector(
        '[role="dialog"] [data-edit-version="${seeded.thirdId}"] [data-version-label]',
      )
      return {
        cover: stateOf('${seeded.secondId}'),
        root: stateOf('${seeded.rootId}'),
        coverLabel: document.querySelector('[role="dialog"] [data-version-cover-label]') !== null,
        maskLabel: label === null ? '' : label.textContent.trim(),
        maskTruncated: label !== null && label.scrollWidth > label.clientWidth + 1,
      }
    })()`)

    if (coverState.cover.pressed !== true || coverState.cover.accent !== true) {
      throw new Error(`The cover button is not in the accent state: ${JSON.stringify(coverState)}`)
    }

    if (coverState.root.pressed !== false || coverState.root.accent !== false) {
      throw new Error(`A non-cover button shows the cover state: ${JSON.stringify(coverState)}`)
    }

    if (coverState.coverLabel) {
      throw new Error('The removed Cover label is still rendered')
    }

    if (coverState.maskLabel !== 'V3 · Mask edit' || coverState.maskTruncated) {
      throw new Error(`The mask label truncates: ${JSON.stringify(coverState)}`)
    }

    const deleteButtons = await driver.evaluate(`(() => {
      const count = (id) => {
        return window.__e2e.all(
          '[role="dialog"] [data-edit-version="' + id + '"] button[aria-label^="Delete "]',
        ).length
      }

      return { root: count('${seeded.rootId}'), second: count('${seeded.secondId}') }
    })()`)

    if (deleteButtons.root !== 0 || deleteButtons.second !== 1) {
      throw new Error(`V1 must have no delete button: ${JSON.stringify(deleteButtons)}`)
    }

    const editSlots = await driver.evaluate(`(() => {
      const slots = (id) => {
        return window.__e2e.all(
          '[role="dialog"] [data-edit-version="' + id + '"] [data-edit-slot]',
        )
      }
      const empty = (id) => {
        return window.__e2e.all(
          '[role="dialog"] [data-edit-version="' + id + '"] [data-edit-empty]',
        )
      }
      const third = slots('${seeded.thirdId}')

      return {
        root: slots('${seeded.rootId}').length,
        second: slots('${seeded.secondId}').length,
        third: third.length,
        thirdDisabled: third[0]?.disabled === true,
        secondEmpty: empty('${seeded.secondId}').length,
      }
    })()`)

    if (editSlots.root !== 1 || editSlots.second !== 1 || editSlots.third !== 1) {
      throw new Error(`Every row needs one edit slot: ${JSON.stringify(editSlots)}`)
    }

    if (editSlots.secondEmpty !== 1) {
      throw new Error(`A non-mask row needs an empty edit slot: ${JSON.stringify(editSlots)}`)
    }

    if (editSlots.thirdDisabled !== true) {
      throw new Error(
        `The legacy mask edit button must be disabled with a reason: ${JSON.stringify(editSlots)}`,
      )
    }

    await assertReasonOnHoverAndFocus(
      driver,
      `[role="dialog"] [data-edit-version="${seeded.thirdId}"] [data-mask-edit-trigger]`,
      MASK_EDIT_REASON,
    )

    const thumbSources = await driver.evaluate(`(() => {
      const node = (id) => {
        return document.querySelector('[role="dialog"] [data-edit-version="' + id + '"] [data-version-thumb] img')
      }
      const hasChecker = (id) => {
        return document.querySelector('[role="dialog"] [data-edit-version="' + id + '"] [data-alpha-checker]') !== null
      }

      return {
        cutout: node('${seeded.thirdId}')?.getAttribute('src') ?? '',
        sharp: node('${seeded.secondId}')?.getAttribute('src') ?? '',
        cutoutHasChecker: hasChecker('${seeded.thirdId}'),
        sharpHasChecker: hasChecker('${seeded.secondId}'),
      }
    })()`)

    if (!thumbSources.cutout.includes(`/${seeded.thirdId}.png`)) {
      throw new Error(
        `The mask thumb does not show its version file: ${JSON.stringify(thumbSources)}`,
      )
    }

    if (!thumbSources.cutoutHasChecker) {
      throw new Error(`The mask thumb has no alpha checker: ${JSON.stringify(thumbSources)}`)
    }

    if (thumbSources.sharp.includes('blur=1') || thumbSources.sharpHasChecker) {
      throw new Error(
        `The Upscale thumb must stay sharp and opaque: ${JSON.stringify(thumbSources)}`,
      )
    }

    const coverBeforeClick = (await server.api(`/api/edits/${seeded.record.id}`)).coverId

    await driver.click(`[role="dialog"] [data-edit-version="${seeded.rootId}"] [data-version-open]`)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-version-stage="${seeded.rootId}"]')`,
      WAIT_MS,
      'the clicked version on the stage',
    )
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-version="${seeded.rootId}"][data-edit-current="true"]')`,
      WAIT_MS,
      'the clicked version highlight',
    )
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-version="${seeded.secondId}"][data-edit-cover="true"]')`,
      WAIT_MS,
      'the cover marker after viewing a version',
    )

    const coverAfterClick = (await server.api(`/api/edits/${seeded.record.id}`)).coverId

    if (coverAfterClick !== coverBeforeClick) {
      throw new Error(
        `Clicking a version changed the cover from ${String(coverBeforeClick)} to ${String(coverAfterClick)}`,
      )
    }

    await driver.click(`[role="dialog"] [aria-label="Set V1 · Original as cover"]`)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-version="${seeded.rootId}"][data-edit-cover="true"]')`,
      WAIT_MS,
      'V1 marked as cover',
    )

    const coverMoved = await driver.evaluate(`(() => {
      const stateOf = (id) => {
        const button = document.querySelector(
          '[role="dialog"] [data-edit-version="' + id + '"] button[aria-label$=" as cover"]',
        )
        return {
          pressed: button?.getAttribute('aria-pressed') === 'true',
          accent: button?.className.includes('text-accent') === true,
        }
      }
      return { root: stateOf('${seeded.rootId}'), second: stateOf('${seeded.secondId}') }
    })()`)

    if (coverMoved.root.pressed !== true || coverMoved.root.accent !== true) {
      throw new Error(
        `The new cover button is not in the accent state: ${JSON.stringify(coverMoved)}`,
      )
    }

    if (coverMoved.second.pressed !== false || coverMoved.second.accent !== false) {
      throw new Error(`The old cover button kept the accent state: ${JSON.stringify(coverMoved)}`)
    }

    await driver.clickLabel('Close')
    await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the dialog to close')
    await driver.waitFor(
      `document.querySelector('${tile} img')?.src.includes('${seeded.rootId}') === true`,
      WAIT_MS,
      'the card thumb on the new cover',
    )

    await recordToasts(driver)
    await driver.mouseClick(`${tile} [aria-label="More actions"]`)
    await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, WAIT_MS, 'the more menu')

    const clicked = await driver.evaluate(`(() => {
      const item = window.__e2e.all('[role="menuitem"]').find((node) => {
        return node.innerText.includes('Export all versions')
      })

      if (item === undefined) {
        return false
      }

      item.click()
      return true
    })()`)

    if (!clicked) {
      throw new Error('The more menu has no export all versions item')
    }

    const sawExportToast = await driver.evaluate(
      `new Promise((resolve) => {
      const hasToast = () => {
        return (window.__e2eToasts ?? []).some((text) => text.includes('Exporting 3 versions'))
      }
      if (hasToast()) {
        resolve(true)
        return
      }
      const observer = new MutationObserver(() => {
        if (hasToast()) {
          observer.disconnect()
          clearTimeout(timer)
          resolve(true)
        }
      })
      observer.observe(document.body, { childList: true, subtree: true, characterData: true })
      const timer = setTimeout(() => {
        observer.disconnect()
        resolve(false)
      }, ${EXPORT_WAIT_MS})
    })`,
      EXPORT_WAIT_MS + 5_000,
    )

    if (!sawExportToast) {
      const toasts = await driver.evaluate(`window.__e2eToasts ?? []`)

      throw new Error(`The export count toast is missing. Toasts: ${JSON.stringify(toasts)}`)
    }

    await driver.mouseClick(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the details dialog')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"] [aria-label*="as a new card"]')`,
      WAIT_MS,
      'no save as new card action',
    )
    await driver.clickLabel('Close')
    await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the dialog to close')

    if (process.env.E2E_MASK_SHOT === '1') {
      await captureBlurFocusBand(context, tile)
    }

    await assertToolInputSize(server, seeded)

    console.log(
      `edit-stack ${String(width)}: badge, cover, export, blurred thumbs and V2 tool input passed`,
    )
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/**']

export const editStackCases = [
  {
    name: 'history/edit-stack',
    run: editStack,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'history/delete-version-twice',
    run: deleteVersionTwice,
    needsSeed: false,
    fresh: true,
  },
]
