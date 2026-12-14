import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import {
  assertReasonOnHoverAndFocus,
  gotoTab,
  MASK_EDIT_REASON,
  openApp,
  resetLocal,
  setView,
} from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000

function createdAtOf(minute) {
  return new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()
}

function version(params) {
  const { id, parentId, label, file, width, height } = params

  const entry = {
    id,
    parentId,
    toolId: params.toolId ?? 'upscale',
    file,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: params.createdAt ?? '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }

  if (params.hidden === true) {
    entry.hidden = true
  }

  if (params.generationId !== undefined) {
    entry.generationId = params.generationId
  }

  return entry
}

async function solidPng(file, size, color) {
  await sharp({
    create: { width: size.width, height: size.height, channels: 3, background: color },
  })
    .png()
    .toFile(file)
}

async function seedStack(server) {
  const record = await seedImage(server, `e2e cover column ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const rootId = randomUUID()
  const secondId = randomUUID()
  const thirdId = randomUUID()
  const fourthId = randomUUID()
  const generationId = randomUUID()
  // Sixteen siblings put the mask row at V19, the longest label the panel must fit.
  const fillerIds = Array.from({ length: 16 }, () => {
    return randomUUID()
  })
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const secondFile = `${secondId}.png`
  const thirdFile = `${thirdId}.png`
  const fourthFile = `${fourthId}.png`
  const secondSize = { width: output.width * 2, height: output.height * 2 }

  // A mask version's price comes from the generation its id points at, so the
  // fixture keeps a priced copy. Attached marks it hidden from the History grid.
  const generation = {
    ...record,
    id: generationId,
    attachedTo: { recordId: record.id, versionId: thirdId },
    cost: {
      ...record.cost,
      estimatedUsd: 0.04,
      actualUsd: 0.04,
      priceSource: 'mock',
      billed: true,
    },
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(
    path.join(server.storageRoot, 'images', `${generationId}.json`),
    JSON.stringify(generation),
  )
  await solidPng(path.join(dir, secondFile), secondSize, { r: 255, g: 0, b: 0 })
  await solidPng(path.join(dir, thirdFile), output, { r: 0, g: 0, b: 255 })
  await solidPng(path.join(dir, fourthFile), output, { r: 0, g: 255, b: 0 })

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
      }),
      version({
        id: secondId,
        parentId: rootId,
        label: 'Upscale 4x',
        file: `edits/${record.id}/${secondFile}`,
        width: secondSize.width,
        height: secondSize.height,
      }),
      ...fillerIds.map((id, index) => {
        return version({
          id,
          parentId: rootId,
          label: 'Upscale 4x',
          file: `edits/${record.id}/${thirdFile}`,
          width: output.width,
          height: output.height,
          createdAt: createdAtOf(index + 1),
        })
      }),
      version({
        id: thirdId,
        parentId: rootId,
        label: 'Mask edit',
        file: `edits/${record.id}/${thirdFile}`,
        width: output.width,
        height: output.height,
        toolId: 'mask',
        generationId,
        createdAt: createdAtOf(17),
      }),
      version({
        id: fourthId,
        parentId: thirdId,
        label: 'Raw model output',
        file: `edits/${record.id}/${fourthFile}`,
        width: output.width,
        height: output.height,
        toolId: 'mask',
        generationId,
        hidden: true,
      }),
    ],
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))

  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: secondId }),
  })

  return { record, output, rootId, secondId, thirdId, fourthId }
}

async function captureDpr2(driver, width, height) {
  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')
  console.log(
    `# screenshot ${await driver.captureScreenshot(`version-cover-column-${String(width)}`)}`,
  )
}

async function tooltipTextAfterFocus(driver, selector) {
  await driver.focus(selector)
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 1`,
    5_000,
    `the tooltip on ${selector}`,
  )

  const text = await driver.evaluate(
    `window.__e2e.all('[role="tooltip"]')[0]?.textContent.trim() ?? ''`,
  )

  await driver.evaluate(
    `document.activeElement instanceof HTMLElement && document.activeElement.blur()`,
  )
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    5_000,
    'the tooltip to close',
  )

  return text
}

async function coverColumn(context) {
  const { driver, server, width, height } = context
  const seeded = await seedStack(server)
  const tile = `#history-item-${seeded.output.id}`

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the stacked image tile')

    await driver.mouseClick(`${tile} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.all('[role="dialog"] [data-edit-version]').length >= 3`,
      WAIT_MS,
      'the version rows',
    )

    const order = await driver.evaluate(`(() => {
      const rootId = ${JSON.stringify(seeded.rootId)}
      const boxOf = (node) => {
        if (node === null) return null
        const rect = node.getBoundingClientRect()
        return { left: Math.round(rect.left), right: Math.round(rect.right) }
      }
      return window.__e2e.all('[role="dialog"] [data-edit-version]').map((row) => {
        const cover = row.querySelector('button[aria-label^="Set "][aria-label$=" as cover"]')
        const remove = row.querySelector('button[aria-label^="Delete "]')
        const edit = row.querySelector('[data-edit-slot]')
        const labelNode = row.querySelector('[data-version-label]')
        const fromNode = row.querySelector('[data-version-from]')
        return {
          id: row.getAttribute('data-edit-version'),
          label: row.innerText.trim(),
          labelText: labelNode === null ? '' : labelNode.textContent.trim(),
          fromText: fromNode === null ? null : fromNode.textContent.trim(),
          hasFromIcon: fromNode?.querySelector('svg') !== null && fromNode !== null,
          labelTruncated:
            labelNode !== null && labelNode.scrollWidth > labelNode.clientWidth + 1,
          labelWidth:
            labelNode === null
              ? null
              : { client: labelNode.clientWidth, scroll: labelNode.scrollWidth },
          labelBox: boxOf(labelNode),
          editBox: boxOf(edit),
          deleteBox: boxOf(remove),
          coverBox: boxOf(cover),
          isCover: row.getAttribute('data-edit-cover') === 'true',
          coverPressed: cover?.getAttribute('aria-pressed') === 'true',
          coverAccent: cover?.className.includes('text-accent') === true,
          coverAria: cover?.getAttribute('aria-label') ?? '',
          isOriginal: row.getAttribute('data-edit-version') === rootId,
          hasDelete: remove !== null,
          hasEditSlot: edit !== null,
          editDisabled: edit?.disabled === true,
          editLeft: edit === null ? null : Math.round(edit.getBoundingClientRect().left),
          deleteLeft: remove === null ? null : Math.round(remove.getBoundingClientRect().left),
          coverLeft: cover === null ? null : Math.round(cover.getBoundingClientRect().left),
          coverIsLast: row.lastElementChild === cover,
        }
      })
    })()`)

    if (order.length < 3) {
      throw new Error(`Only ${String(order.length)} version rows`)
    }

    for (const row of order) {
      if (row.coverLeft === null) {
        throw new Error(`No cover action in ${row.label}`)
      }

      if (!row.coverIsLast) {
        throw new Error(`The cover is not the last action in ${row.label}`)
      }

      if (row.coverPressed !== row.isCover) {
        throw new Error(`The cover button pressed state is wrong in ${row.label}`)
      }

      if (row.coverAccent !== row.isCover) {
        throw new Error(`The cover accent is wrong in ${row.label}`)
      }

      if (!row.coverAria.endsWith(' as cover')) {
        throw new Error(`The cover button lost its accessible name in ${row.label}`)
      }

      if (row.isOriginal && row.hasDelete) {
        throw new Error(`The Original row has a delete button: ${row.label}`)
      }

      if (!row.isOriginal && !row.hasDelete) {
        throw new Error(`A child version has no delete button: ${row.label}`)
      }

      if (!row.hasEditSlot) {
        throw new Error(`No edit slot in ${row.label}`)
      }

      if (!row.isOriginal && row.editLeft !== null && row.deleteLeft !== null) {
        if (row.editLeft >= row.deleteLeft) {
          throw new Error(`The edit slot must sit left of delete in ${row.label}`)
        }
      }

      if (row.label.includes('Mask edit') && row.editDisabled !== true) {
        throw new Error(`A legacy mask row needs a disabled edit button: ${row.label}`)
      }
    }

    const hasCoverLabel = await driver.evaluate(
      `document.querySelector('[role="dialog"] [data-version-cover-label]') !== null`,
    )

    if (hasCoverLabel) {
      throw new Error('The removed Cover label is still in the version row')
    }

    // Center the row so focus does not scroll again. Radix closes a tooltip
    // when the scroll container holding its trigger scrolls, so the scroll
    // must settle before the focus opens it.
    await driver.evaluate(
      `document.querySelector('[role="dialog"] [data-edit-version="${seeded.thirdId}"]')?.scrollIntoView({ block: 'center' })`,
    )
    await driver.evaluate(
      `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`,
    )

    await assertReasonOnHoverAndFocus(
      driver,
      `[role="dialog"] [data-edit-version="${seeded.thirdId}"] [data-mask-edit-trigger]`,
      MASK_EDIT_REASON,
    )

    const maskRow = order.find((row) => {
      return row.label.includes('Mask edit')
    })
    const fullRow = order.find((row) => {
      return row.label.includes('Raw model output')
    })
    const numberIn = (label) => {
      return Number((label.match(/V(\d+)/) ?? [])[1])
    }

    if (maskRow === undefined || fullRow === undefined) {
      throw new Error('The Mask edit or Raw model output row is missing')
    }

    if (numberIn(fullRow.label) !== numberIn(maskRow.label) + 1) {
      throw new Error(`Raw model output ${fullRow.label} is not after ${maskRow.label}`)
    }

    if (numberIn(maskRow.label) !== 19) {
      throw new Error(`The mask row is ${maskRow.label}, expected V19`)
    }

    if (maskRow.fromText !== 'V1' || maskRow.hasFromIcon !== true) {
      throw new Error(
        `The mask row origin is ${JSON.stringify(maskRow)}, expected a link icon and V1`,
      )
    }

    if (maskRow.label.includes('from V')) {
      throw new Error(`The mask row still spells out the origin: ${maskRow.label}`)
    }

    if (maskRow.labelText !== 'V19 · Mask edit' || maskRow.labelTruncated) {
      throw new Error(`The mask label truncates: ${JSON.stringify(maskRow)}`)
    }

    console.log(
      `# version label ${JSON.stringify({ label: maskRow.labelText, width: maskRow.labelWidth })}`,
    )

    const sizeSelector = `[role="dialog"] [data-edit-version="${seeded.thirdId}"] [data-version-size]`

    await driver.waitFor(
      `(document.querySelector(${JSON.stringify(sizeSelector)})?.textContent ?? '').includes('$')`,
      WAIT_MS,
      'the mask version price on its size line',
    )

    const sizeLine = await driver.evaluate(
      `document.querySelector(${JSON.stringify(sizeSelector)})?.textContent.trim() ?? ''`,
    )
    const expectedSizeLine = `${String(seeded.output.width)}×${String(seeded.output.height)} · $0.04`

    if (sizeLine !== expectedSizeLine) {
      throw new Error(`The mask size line is ${JSON.stringify(sizeLine)}`)
    }

    console.log(`# version size line ${JSON.stringify(sizeLine)}`)

    const separatorRow = `[role="dialog"] [data-edit-version="${seeded.thirdId}"]`
    const separatorSpacing = await driver.evaluate(`(() => {
      const separator = document.querySelector(${JSON.stringify(`${separatorRow} [data-version-separator]`)})
      if (separator === null) return null
      return {
        text: separator.textContent,
        whiteSpace: getComputedStyle(separator).whiteSpace,
        width: Math.round(separator.getBoundingClientRect().width),
      }
    })()`)

    if (
      separatorSpacing === null ||
      separatorSpacing.text !== ' · ' ||
      separatorSpacing.whiteSpace !== 'pre' ||
      separatorSpacing.width <= 4
    ) {
      throw new Error(
        `The size line dot has no space around it: ${JSON.stringify(separatorSpacing)}`,
      )
    }

    const priceFit = await driver.evaluate(`(() => {
      const meta = document.querySelector(${JSON.stringify(sizeSelector)})
      const price = meta?.querySelector('[data-version-price]')
      if (meta === null || meta === undefined || price === null || price === undefined) return null
      const metaBox = meta.getBoundingClientRect()
      const priceBox = price.getBoundingClientRect()
      return {
        text: price.textContent.trim(),
        overflow: meta.scrollWidth - meta.clientWidth,
        priceRight: Math.round(priceBox.right),
        metaRight: Math.round(metaBox.right),
      }
    })()`)

    if (priceFit === null || priceFit.text !== '$0.04') {
      throw new Error(`The mask price is missing: ${JSON.stringify(priceFit)}`)
    }

    if (priceFit.overflow > 1 || priceFit.priceRight > priceFit.metaRight + 1) {
      throw new Error(`The mask price is cut: ${JSON.stringify(priceFit)}`)
    }

    const centreRow = async (versionId) => {
      await driver.evaluate(
        `document.querySelector('[role="dialog"] [data-edit-version="${versionId}"]')?.scrollIntoView({ block: 'center' })`,
      )
      await driver.evaluate(
        `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`,
      )
    }

    await centreRow(seeded.secondId)

    const coverTooltip = await tooltipTextAfterFocus(
      driver,
      `[role="dialog"] [data-edit-version="${seeded.secondId}"] button[aria-label$=" as cover"]`,
    )

    if (coverTooltip !== 'Cover') {
      throw new Error(`The active cover tooltip is ${JSON.stringify(coverTooltip)}`)
    }

    await centreRow(seeded.rootId)

    const setCoverTooltip = await tooltipTextAfterFocus(
      driver,
      `[role="dialog"] [data-edit-version="${seeded.rootId}"] button[aria-label$=" as cover"]`,
    )

    if (setCoverTooltip !== 'Set as cover') {
      throw new Error(`The set cover tooltip is ${JSON.stringify(setCoverTooltip)}`)
    }

    const coverRow = order.find((row) => {
      return row.id === seeded.secondId
    })

    if (coverRow === undefined) {
      throw new Error('The Cover row is missing')
    }

    const boxes = [coverRow.labelBox, coverRow.editBox, coverRow.deleteBox, coverRow.coverBox]

    if (boxes.includes(null)) {
      throw new Error(`The Cover row has a missing box: ${JSON.stringify(coverRow)}`)
    }

    if (!(coverRow.labelBox.right <= coverRow.editBox.left)) {
      throw new Error(`The Cover row label overlaps the edit slot: ${JSON.stringify(coverRow)}`)
    }

    if (!(coverRow.editBox.right <= coverRow.deleteBox.left)) {
      throw new Error(`The edit slot overlaps delete: ${JSON.stringify(coverRow)}`)
    }

    if (!(coverRow.deleteBox.right <= coverRow.coverBox.left)) {
      throw new Error(`Delete overlaps the cover button: ${JSON.stringify(coverRow)}`)
    }

    const fullEdit = await driver.evaluate(
      `document.querySelector('[role="dialog"] [data-edit-version="${seeded.fourthId}"] [data-mask-version-edit]') !== null`,
    )

    if (fullEdit) {
      throw new Error('The Raw model output row has an edit mask button')
    }

    const lefts = new Set(
      order.map((row) => {
        return row.coverLeft
      }),
    )

    if (lefts.size !== 1) {
      throw new Error(
        `Cover buttons sit on ${String(lefts.size)} x positions: ${[...lefts].join(', ')}`,
      )
    }

    await captureDpr2(driver, width, height)

    console.log(`cover column: ${String(order.length)} rows on x=${String([...lefts][0])}`)
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => {
      return null
    })
  }
}

async function seedNarrowVideoStack(server) {
  const record = await seedVideo(server, `e2e narrow versions ${String(Date.now())}`, {
    presetId: 'seedance-2.5',
    aspectRatio: '16:9',
    resolution: '480p',
  })
  const rootId = randomUUID()
  const secondId = randomUUID()
  const thirdId = randomUUID()
  const file = `videos/${record.id}.mp4`
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const stack = {
    recordId: record.id,
    coverId: rootId,
    versions: [
      version({ id: rootId, parentId: null, label: 'Original', file, width: 1280, height: 720 }),
      version({
        id: secondId,
        parentId: rootId,
        label: 'Upscale 4x',
        file,
        width: 1280,
        height: 720,
      }),
      // A sibling after V2 names its parent, so the row shows the secondary text.
      version({
        id: thirdId,
        parentId: rootId,
        label: 'Mask edit',
        file,
        width: 1280,
        height: 720,
        toolId: 'mask',
        createdAt: createdAtOf(1),
      }),
    ],
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: rootId }),
  })

  return { record, rootId, secondId, thirdId }
}

async function narrowCard(context) {
  const { driver, server } = context
  const seeded = await seedNarrowVideoStack(server)
  const record = `[data-demo-record="${seeded.record.id}"]`

  try {
    await openApp(context)
    // The narrowest row lives at the smallest window and the largest zoom.
    await driver.setViewport(1440, 900, 1)
    await resetLocal(driver, [STORAGE_KEYS.historyView])
    await gotoTab(driver, 'Video')
    await setView(driver, 'List')
    await driver.waitFor(
      `window.__e2e.exists('${record} [data-details-panel]')`,
      WAIT_MS,
      'the list row details panel',
    )
    await driver.focus('main[data-landmark="studio-main"]:not([hidden]) [aria-label="Zoom"]')
    await driver.pressKey('End')
    await driver.waitFor(
      `(() => {
        const panel = document.querySelector('${record} [data-details-panel]')
        return panel !== null && Math.round(panel.getBoundingClientRect().width) <= 241
      })()`,
      WAIT_MS,
      'the narrowest list details panel',
    )

    const narrow = await driver.evaluate(`(() => {
      const panel = document.querySelector('${record} [data-details-panel]')
      const rows = window.__e2e.all('${record} [data-edit-version]')
      return {
        panelWidth: panel === null ? null : Math.round(panel.getBoundingClientRect().width),
        rows: rows.map((node) => {
          const label = node.querySelector('[data-version-label]')
          const from = node.querySelector('[data-version-from]')
          return {
            id: node.getAttribute('data-edit-version'),
            labelText: label === null ? '' : label.textContent.trim(),
            labelTruncated: label !== null && label.scrollWidth > label.clientWidth + 1,
            hasFrom: from !== null,
            fromVisible: from !== null && from.getClientRects().length > 0,
          }
        }),
      }
    })()`)

    if (narrow.panelWidth === null || narrow.panelWidth > 241) {
      throw new Error(`The list details panel is ${JSON.stringify(narrow.panelWidth)} wide`)
    }

    const original = narrow.rows.find((entry) => {
      return entry.id === seeded.rootId
    })
    const maskRow = narrow.rows.find((entry) => {
      return entry.id === seeded.thirdId
    })

    if (original === undefined || original.labelText !== 'V1 · Original') {
      throw new Error(`The Original label is ${JSON.stringify(original)}`)
    }

    if (original.labelTruncated) {
      throw new Error(`The Original label truncates at ${String(narrow.panelWidth)}px`)
    }

    if (maskRow === undefined || !maskRow.hasFrom) {
      throw new Error(`The mask row shows no from text: ${JSON.stringify(maskRow)}`)
    }

    if (maskRow.fromVisible) {
      throw new Error(`The from text survives at ${String(narrow.panelWidth)}px`)
    }

    console.log(`# narrow card ${String(narrow.panelWidth)}px: ${JSON.stringify(narrow.rows)}`)

    await driver.setViewport(1440, 900, 2)
    await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')
    console.log(
      `# screenshot ${await driver.captureScreenshot('version-cover-column-narrow-1440')}`,
    )
  } finally {
    await server.api(`/api/videos/${seeded.record.id}`, { method: 'DELETE' }).catch(() => {
      return null
    })
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/details/**', 'src/features/media-picker/references/**']

export const versionCoverColumnCases = [
  {
    name: 'history/version-cover-column',
    run: coverColumn,
  },
  {
    name: 'history/version-cover-column-narrow',
    run: narrowCard,
  },
]
