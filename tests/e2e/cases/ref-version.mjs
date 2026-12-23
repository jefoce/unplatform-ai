import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import {
  captureDpr2,
  clickGenerate,
  gotoTab,
  openApp,
  openImagePicker,
  pickerTab,
  resetLocal,
  setPrompt,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const POLL_MS = 250

function version(params) {
  const { id, parentId, label, file, width, height, createdAt } = params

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
  }
}

async function solidPng(file, size, color) {
  await sharp({
    create: { width: size.width, height: size.height, channels: 3, background: color },
  })
    .png()
    .toFile(file)
}

/**
 * Seeds one image with a three-version stack, cover on V3.
 */
async function seedThreeVersions(server) {
  const record = await seedImage(server, `e2e ref version ${String(Date.now())}`)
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

  await fs.mkdir(dir, { recursive: true })
  await solidPng(path.join(dir, secondFile), output, { r: 255, g: 0, b: 0 })
  await solidPng(path.join(dir, thirdFile), output, { r: 0, g: 0, b: 255 })

  const stack = {
    recordId: record.id,
    coverId: thirdId,
    versions: [
      version({
        id: rootId,
        parentId: null,
        label: 'Original',
        createdAt: '2026-01-01T00:00:00.000Z',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
      }),
      version({
        id: secondId,
        parentId: rootId,
        label: 'Upscale 4x',
        createdAt: '2026-01-01T00:00:01.000Z',
        file: `edits/${record.id}/${secondFile}`,
        width: output.width,
        height: output.height,
      }),
      version({
        id: thirdId,
        parentId: secondId,
        label: 'Mask edit',
        createdAt: '2026-01-01T00:00:02.000Z',
        file: `edits/${record.id}/${thirdFile}`,
        width: output.width,
        height: output.height,
      }),
    ],
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))

  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: thirdId }),
  })

  return { record, secondFile, secondId }
}

async function imageIds(server) {
  const result = await server.api('/api/images')

  return result.items.map((item) => {
    return item.id
  })
}

async function waitNewImage(server, before) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const result = await server.api('/api/images')
    const created = result.items.find((item) => {
      return !before.includes(item.id) && item.status === 'completed'
    })

    if (created !== undefined) {
      return created
    }

    await new Promise((resolve) => {
      setTimeout(resolve, POLL_MS)
    })
  }

  throw new Error('The UI generation never finished')
}

async function tileHasChip(driver, outputId) {
  return driver.evaluate(`(() => {
    const tiles = [...document.querySelectorAll('[aria-label^="Use "]')].map((button) => {
      return button.parentElement?.parentElement
    })
    const tile = tiles.find((node) => node !== null && node !== undefined && node.innerHTML.includes(${JSON.stringify(outputId)}))
    if (tile === undefined || tile === null) return null
    return tile.querySelector('[aria-label^="Version "]') !== null
  })()`)
}

async function clickStackUse(driver, recordId) {
  const clicked = await driver.evaluate(`(() => {
    const buttons = [...document.querySelectorAll('[aria-label^="Use "]')]
    const button = buttons.find((node) => {
      const tile = node.parentElement?.parentElement
      return tile !== null && tile !== undefined && tile.innerHTML.includes(${JSON.stringify(recordId)})
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No Use button in the stack tile')
  }
}

async function refVersionCase(context) {
  const { driver, server, width, height } = context
  const seeded = await seedThreeVersions(server)
  const plain = await seedImage(server, `e2e single version ${String(Date.now())}`)
  const plainOutput = plain.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (plainOutput === undefined) {
    throw new Error('The single-version image has no saved output')
  }

  const before = await imageIds(server)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')

    await openImagePicker(driver)
    await pickerTab(driver, 'Generations')

    // An earlier case in the shard can leave its own stack tile in the picker.
    // Scope the chip to the fresh stack so another record cannot answer the click.
    const tileExpr = `window.__e2e.all('[data-picker-tile]').find((tile) => tile.innerHTML.includes(${JSON.stringify(seeded.record.id)}))`

    await driver.waitFor(
      `(() => {
        const tile = ${tileExpr}
        if (tile === undefined) return false
        const chip = tile.querySelector('[aria-label^="Version "]')
        if (chip === null) return false
        chip.click()
        return true
      })()`,
      WAIT_MS,
      'the stack version chip',
    )
    await driver.waitFor(
      `(() => {
        const row = window.__e2e.all('[data-version-popover] button').find((node) => node.innerText.includes('Upscale 4x'))
        if (row === undefined) return false
        row.click()
        return true
      })()`,
      WAIT_MS,
      'the V2 row',
    )
    await driver.waitFor(
      `(() => {
        const tile = ${tileExpr}
        const chip = tile?.querySelector('[aria-label^="Version "]')
        return chip !== undefined && chip !== null && chip.getAttribute('aria-label').startsWith('Version 2')
      })()`,
      WAIT_MS,
      'the chip to switch to V2',
    )
    await driver.waitFor(
      `window.__e2e.all('[aria-label^="Use "]').length > 0`,
      WAIT_MS,
      'the generation tile',
    )
    await captureDpr2({
      driver,
      width,
      height,
      name: `reference-version-chip-${String(width)}`,
    })
    await clickStackUse(driver, seeded.record.id)
    await driver.waitFor(
      `window.__e2e.exists('[data-image-references] [aria-label^="Remove "]')`,
      WAIT_MS,
      'the image reference',
    )

    await setPrompt(driver, `e2e ref version submit ${String(Date.now())}`)
    await clickGenerate(driver)

    const record = await waitNewImage(server, before)
    const uploadId = record.input.references.at(0)

    if (uploadId === undefined) {
      throw new Error('The generation has no reference')
    }

    const uploads = await server.api(`/api/uploads?ids=${uploadId}`)
    const target = uploads.at(0)?.target ?? ''

    if (!target.endsWith(seeded.secondFile)) {
      throw new Error(`Expected V2 ${seeded.secondFile}, got ${target}`)
    }

    await openImagePicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label^="Version "]')`,
      WAIT_MS,
      'the chip on the stack record',
    )

    const hasChip = await tileHasChip(driver, plain.id)

    if (hasChip !== false) {
      throw new Error(`The single-version record shows a chip: ${String(hasChip)}`)
    }

    console.log(`ref version submitted ${seeded.secondFile}`)
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/images/${plain.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/media-picker/**', 'src/server/tools/source.ts']

export const refVersionCases = [
  {
    name: 'tools/ref-version',
    run: refVersionCase,
  },
]
