import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { gotoTab, openApp, openImagePicker, pickerTab } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 15_000

function versionEntry(params) {
  const { id, parentId, label, file, width, height } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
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

async function seedVersionStack(server) {
  const record = await seedImage(server, `e2e version popover ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const dir = path.join(server.storageRoot, 'edits', record.id)
  const rootId = randomUUID()
  const versions = [
    versionEntry({
      id: rootId,
      parentId: null,
      label: 'Original',
      file: `images/${output.file}`,
      width: output.width,
      height: output.height,
    }),
  ]

  await fs.mkdir(dir, { recursive: true })

  let parentId = rootId

  for (let index = 2; index <= 7; index += 1) {
    const id = randomUUID()
    const file = `${id}.png`
    const width = 3000
    const height = 1200

    await solidPng(path.join(dir, file), { width, height }, { r: 30, g: 90, b: 150 })
    versions.push(
      versionEntry({
        id,
        parentId,
        label: `Step ${String(index)}`,
        file: `edits/${record.id}/${file}`,
        width,
        height,
      }),
    )
    parentId = id
  }

  const stack = { recordId: record.id, coverId: parentId, versions }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: parentId }),
  })

  return record
}

const VERSION_REPORT = `(() => {
  const popover = document.querySelector('[data-version-popover]')
  const preview = document.querySelector('[data-version-preview]')
  const list = document.querySelector('[data-version-list]')
  const inner = list?.querySelector(':scope > div')
  if (popover === null || preview === null || list === null || !inner) return null
  const popoverBox = popover.getBoundingClientRect()
  const previewBox = preview.getBoundingClientRect()
  const listBox = list.getBoundingClientRect()
  const style = getComputedStyle(popover)
  const selected = list.querySelector('[data-selected="true"]')
  return {
    previewHeight: previewBox.height,
    listHeight: listBox.height,
    listBottom: listBox.bottom,
    previewBottom: previewBox.bottom,
    scrolls: inner.scrollHeight > inner.clientHeight + 1,
    fade: document.querySelector('[data-version-fade]') !== null,
    selectedTop: selected?.getBoundingClientRect().top ?? null,
    listTop: listBox.top,
    paddingTop: Number.parseFloat(style.paddingTop),
    paddingBottom: Number.parseFloat(style.paddingBottom),
    popoverHeight: popoverBox.height,
    rows: inner.children.length,
  }
})()`

async function pickerVersionsCase(context) {
  const { driver, server } = context

  await seedVersionStack(server)
  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Add references"]')`,
    WAIT_MS,
    'the add references button',
  )
  await openImagePicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.exists('[data-picker-tile] button[aria-label*="choose a reference version"]')`,
    WAIT_MS,
    'the version chip',
  )
  await driver.click('[data-picker-tile] button[aria-label*="choose a reference version"]')
  await driver.waitFor(
    `(() => {
      const preview = document.querySelector('[data-version-preview]')
      const list = document.querySelector('[data-version-list]')
      const image = preview?.querySelector('img')
      return list !== null && list.clientHeight > 0 && image !== null && image.complete && image.naturalWidth > 0
    })()`,
    WAIT_MS,
    'the version preview',
  )

  const report = await driver.evaluate(VERSION_REPORT)

  if (report === null) {
    throw new Error('The version popover is missing')
  }

  console.log(`# versions ${JSON.stringify(report)}`)

  if (Math.abs(report.listHeight - report.previewHeight) > 1) {
    throw new Error(
      `Version column ${String(report.listHeight)} does not match image ${String(report.previewHeight)}`,
    )
  }

  if (!report.scrolls) {
    throw new Error('The version column does not scroll')
  }

  if (Math.abs(report.listBottom - report.previewBottom) > 1) {
    throw new Error('The version column leaves a gap under the image')
  }

  if (!report.fade) {
    throw new Error('The version column has no fade with more rows')
  }

  const expected = report.previewHeight + report.paddingTop + report.paddingBottom

  if (Math.abs(report.popoverHeight - expected) > 1) {
    throw new Error(
      `Popover height ${String(report.popoverHeight)} does not match image plus padding ${String(expected)}`,
    )
  }

  if (report.selectedTop === null || report.selectedTop < report.listTop - 1) {
    throw new Error('The selected version is not in view')
  }

  console.log(`# screenshot ${await driver.captureScreenshot('version-popover')}`)
}

export const widths = [1440]

export const globs = ['src/features/media-picker/references/**']

export const versionPopoverCases = [
  {
    name: 'versions/picker-popover',
    run: pickerVersionsCase,
    needsSeed: false,
  },
]
