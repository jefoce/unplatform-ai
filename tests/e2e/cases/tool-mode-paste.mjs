import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import { gotoTab, openApp, pickerTab, setView, waitForLabel, waitPicker } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 60_000
const META_MODIFIER = 4

const IMAGE = await sharp({
  create: {
    width: 24,
    height: 24,
    channels: 3,
    background: { r: 210, g: 70, b: 40 },
  },
})
  .png()
  .toBuffer()

const DROP_IMAGE = await sharp({
  create: {
    width: 28,
    height: 20,
    channels: 3,
    background: { r: 40, g: 160, b: 90 },
  },
})
  .png()
  .toBuffer()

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

async function pickTool(driver, tool) {
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

async function setClipboardImage(driver, bytes) {
  const base64 = bytes.toString('base64')
  const result = await driver.evaluate(`(async () => {
    try {
      const bytes = Uint8Array.from(atob(${JSON.stringify(base64)}), (char) => char.charCodeAt(0))
      const blob = new Blob([bytes], { type: 'image/png' })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      return 'ok'
    } catch (error) {
      return String(error)
    }
  })()`)

  if (result !== 'ok') {
    throw new Error(`The clipboard image was not set: ${result}`)
  }
}

async function dispatchPaste(driver) {
  await driver.pressKey('v', 'KeyV', META_MODIFIER)
}

async function dispatchDrop(driver, filePath, box) {
  const base64 = await fs.readFile(filePath).then((buffer) => {
    return buffer.toString('base64')
  })
  const data = {
    items: [{ mimeType: 'image/png', data: base64, title: path.basename(filePath) }],
    files: [filePath],
    dragOperationsMask: 1,
  }
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2

  await driver.send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data })
  await driver.send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data })
  await driver.send('Input.dispatchDragEvent', { type: 'drop', x, y, data })
}

async function readBarBox(driver) {
  return driver.evaluate(`(() => {
    const bar = document.querySelector('[data-landmark="prompt-bar-surface"]')
    if (bar === null) return null
    const box = bar.getBoundingClientRect()
    return { left: box.left, top: box.top, width: box.width, height: box.height }
  })()`)
}

async function readInputThumb(driver) {
  return driver.evaluate(
    `document.querySelector('[data-tool-bar-input-thumb]')?.getAttribute('src') ?? null`,
  )
}

async function waitForInputThumbChange(driver, previous) {
  await driver.waitFor(
    `(() => {
      const thumb = document.querySelector('[data-tool-bar-input-thumb]')
      return thumb !== null && thumb.getAttribute('src') !== ${JSON.stringify(previous)}
    })()`,
    WAIT_MS,
    'the tool input thumb to change',
  )
}

/**
 * Paste and drop in tool mode replace the tool input, and model mode is unchanged.
 */
async function pasteDropCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e tool paste ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const dropPath = path.join(os.tmpdir(), `tool-mode-drop-${String(Date.now())}.png`)

  await fs.writeFile(dropPath, DROP_IMAGE)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openToolPicker(driver)
    await pickTool(driver, 'restore')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="restore"]')`,
      WAIT_MS,
      'the restore tool mode',
    )

    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${record.preset.title} generation`)

    const sourceThumb = await readInputThumb(driver)

    if (sourceThumb === null) {
      throw new Error('The tool input has no thumb')
    }

    await setClipboardImage(driver, IMAGE)
    await dispatchPaste(driver)
    await waitForInputThumbChange(driver, sourceThumb)

    const pastedThumb = await readInputThumb(driver)

    await driver.waitFor(
      `(() => {
        const title = document.querySelector('[data-tool-bar-input-title]')
        return title !== null && title.innerText.includes('Saved image')
      })()`,
      WAIT_MS,
      'the pasted upload input',
    )

    const barBox = await readBarBox(driver)

    if (barBox === null) {
      throw new Error('The prompt bar has no box')
    }

    await dispatchDrop(driver, dropPath, barBox)
    await waitForInputThumbChange(driver, pastedThumb)

    const referenceCount = await driver.evaluate(
      `document.querySelectorAll('[data-reference-id]').length`,
    )

    if (referenceCount !== 0) {
      throw new Error(`Tool mode added ${String(referenceCount)} model references`)
    }

    await openToolPicker(driver)
    await clickVisible(driver, '[data-demo-model]')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-input]')`,
      WAIT_MS,
      'the normal prompt bar',
    )

    const normalThumb = await readInputThumb(driver)

    await setClipboardImage(driver, IMAGE)
    await dispatchPaste(driver)

    await driver.waitFor(
      `document.querySelectorAll('[data-reference-id]').length >= 1`,
      WAIT_MS,
      'a model reference from the paste',
    )

    if ((await readInputThumb(driver)) !== normalThumb) {
      throw new Error('A normal-mode paste changed the tool input')
    }

    console.log('# paste and drop replaced the tool input, normal mode kept adding references')
  } finally {
    await fs.rm(dropPath, { force: true })
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const toolModePasteCases = [
  {
    name: 'tools/tool-mode-paste-drop',
    run: pasteDropCase,
  },
]
