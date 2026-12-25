import sharp from 'sharp'

import {
  clickLabelPrefix,
  clickWhenReady,
  confirmDialog,
  gotoTab,
  openApp,
  pickerTab,
  setView,
  waitPicker,
} from '../lib/dom.mjs'
import {
  applyGrade,
  assert,
  chooseLook,
  discardGrade,
  distance,
  EDITOR,
  meanOfFile,
  openGrade,
  openTile,
  openViewer,
  pollServer,
  savedOutput,
  tileOf,
  typeSlider,
  uploadFile,
  versionsOf,
  waitClosed,
  waitEditor,
  waitPreviewChange,
  waitSlider,
  waitVersions,
} from '../lib/grade.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000

/** Largest gap between the preview and the saved picture, in 8-bit steps. */
const PREVIEW_GAP = 2

const DISCARD_TITLE = 'Discard these changes?'

function solidPng(background) {
  return sharp({ create: { width: 320, height: 240, channels: 3, background } })
    .png()
    .toBuffer()
}

function removeImage(server, id) {
  return server.api(`/api/images/${id}`, { method: 'DELETE' }).catch(() => null)
}

function removeVideo(server, id) {
  return server.api(`/api/generations/${id}`, { method: 'DELETE' }).catch(() => null)
}

async function countItems(server, route) {
  const page = await server.api(route)

  return page.items.length
}

async function imageCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e grade picture ${String(Date.now())}`)
  const output = savedOutput(record)

  try {
    const itemsBefore = await countItems(server, '/api/images')

    await openViewer(context, { tab: 'Image', itemId: output.id })

    const original = await openGrade(driver)

    await chooseLook(driver, 'warm')
    const warm = await waitPreviewChange(driver, original)

    await typeSlider(driver, 'Exposure', 1)
    const shown = await waitPreviewChange(driver, warm)

    await applyGrade(driver)

    const stack = await waitVersions(server, record.id, 2)
    const [root, graded] = stack.versions
    const saved = await meanOfFile(server, graded.file)

    assert(graded.parentId === root.id, 'The grade does not descend from the original')
    assert(stack.coverId === graded.id, 'The grade is not on show')
    assert(
      distance(saved, shown) <= PREVIEW_GAP,
      `The saved picture ${saved.join()} is not the preview ${shown.join()}`,
    )
    assert(
      (await countItems(server, '/api/images')) === itemsBefore,
      'Grade made a second History item',
    )
    await driver.waitFor(
      `document.querySelector('[data-edit-version="${graded.id}"]')?.dataset.editCurrent === 'true'`,
      WAIT_MS,
      'the graded version on show',
    )
  } finally {
    await removeImage(server, record.id)
  }
}

async function videoCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e grade clip ${String(Date.now())}`, {
    resolution: '1080p',
  })

  try {
    await openViewer(context, { tab: 'Video', itemId: record.id })

    let original = await openGrade(driver)

    await chooseLook(driver, 'cinematic')
    await waitPreviewChange(driver, original)
    await applyGrade(driver)

    const run = await pollServer(async () => {
      const runs = await server.api('/api/tools')
      const found = runs.find((item) => {
        return item.source.recordId === record.id
      })

      return found?.status === 'running' && (found.progress ?? 0) > 0 ? found : null
    }, 'the clip to render')

    await clickWhenReady(driver, '[aria-label="Cancel Adjust"]')
    await pollServer(async () => {
      const runs = await server.api('/api/tools')
      const isLeft = runs.some((item) => {
        return item.id === run.id && item.status !== 'cancelled'
      })

      return isLeft ? null : run.id
    }, 'the run to be cancelled')
    assert(
      (await versionsOf(server, record.id)).versions.length < 2,
      'The cancelled run saved a version',
    )

    original = await openGrade(driver)
    await chooseLook(driver, 'warm')
    await waitPreviewChange(driver, original)
    await applyGrade(driver)

    const stack = await waitVersions(server, record.id, 2)

    assert(stack.versions[1].file.endsWith('.mp4'), 'The graded version is not a clip')
    await driver.waitFor(
      `window.__e2e.exists('[data-edit-version="${stack.versions[1].id}"]')`,
      WAIT_MS,
      'the graded clip in the version list',
    )
  } finally {
    await removeVideo(server, record.id)
  }
}

async function keepEditing(driver, label) {
  await confirmDialog(driver, DISCARD_TITLE, 'Keep editing')
  await driver.waitFor(
    `!window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes('${DISCARD_TITLE}'))`,
    WAIT_MS,
    `the question after ${label} to close`,
  )
  await waitSlider(driver, 'Contrast', 40)
}

async function clickOutside(driver) {
  const point = { x: 6, y: 450, button: 'left', clickCount: 1 }

  await driver.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point })
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point })
}

async function leaveCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e grade leave ${String(Date.now())}`)

  try {
    await openViewer(context, { tab: 'Image', itemId: savedOutput(record).id })
    await openGrade(driver)

    // Nothing changed yet, so Cancel asks nothing.
    await driver.click('[data-grade-cancel]')
    await waitClosed(driver)

    await openGrade(driver)
    await typeSlider(driver, 'Contrast', 40)

    await driver.click('[data-grade-cancel]')
    await keepEditing(driver, 'Cancel')

    await driver.pressKey('Escape')
    await keepEditing(driver, 'Escape')

    await driver.mouseClick('[role="dialog"] [aria-label="Close"]')
    await keepEditing(driver, 'Close')

    await clickOutside(driver)
    // A question or a close would show within this time.
    await new Promise((resolve) => setTimeout(resolve, 500))

    const state = await driver.evaluate(`({
      isOpen: window.__e2e.exists('${EDITOR}'),
      isAsking: window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes('${DISCARD_TITLE}')),
    })`)

    assert(state.isOpen && !state.isAsking, `A click outside did ${JSON.stringify(state)}`)

    await discardGrade(driver)
    assert(
      (await versionsOf(server, record.id)).versions.length < 2,
      'A discarded grade saved a version',
    )
    await driver.waitFor(
      `window.__e2e.exists('[data-details-panel]')`,
      WAIT_MS,
      'the item viewer behind Grade',
    )
  } finally {
    await removeImage(server, record.id)
  }
}

async function regradeCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e grade again ${String(Date.now())}`)

  try {
    await openViewer(context, { tab: 'Image', itemId: savedOutput(record).id })
    await openGrade(driver)
    await typeSlider(driver, 'Exposure', -1)
    await typeSlider(driver, 'Warmth', 35)
    await applyGrade(driver)

    const first = await waitVersions(server, record.id, 2)

    await driver.waitFor(
      `document.querySelector('[data-edit-version="${first.versions[1].id}"]')?.dataset.editCurrent === 'true'`,
      WAIT_MS,
      'the graded version on show',
    )
    await openGrade(driver)
    await driver.waitFor(
      `document.querySelector('[data-grade-panel] h2')?.innerText === 'Edit adjustments'`,
      WAIT_MS,
      'the title of a second edit',
    )
    await waitSlider(driver, 'Exposure', -1)
    await waitSlider(driver, 'Warmth', 35)
    assert(
      await driver.evaluate(`document.querySelector('[data-grade-apply]').disabled`),
      'Apply is on although nothing changed',
    )

    await typeSlider(driver, 'Exposure', 1)
    await applyGrade(driver)

    const second = await waitVersions(server, record.id, 3)

    assert(
      second.versions[2].parentId === first.versions[0].id,
      'The second grade sits on top of the first one',
    )
  } finally {
    await removeImage(server, record.id)
  }
}

/** Presses near the lower left corner, because the preview button covers the middle. */
async function pressTile(driver, selector) {
  await driver.waitFor(`window.__e2e.exists('${selector}')`, WAIT_MS, 'the picture to match')

  const rect = await driver.evaluate(`window.__e2e.rect('${selector}')`)
  const point = { x: rect.x + 8, y: rect.y + rect.height - 8, button: 'left', clickCount: 1 }

  await driver.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point })
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point })
}

async function matchCase(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const record = await seedImage(server, `e2e grade match ${stamp}`)
  const upload = await uploadFile(server, {
    name: `e2e-match-${stamp}.png`,
    type: 'image/png',
    bytes: await solidPng({ r: 214, g: 120, b: 40 }),
  })

  try {
    await openViewer(context, { tab: 'Image', itemId: savedOutput(record).id })

    const original = await openGrade(driver)

    // A real press, because a press in the picker is a press outside the viewer.
    await driver.mouseClick('[data-grade-match] button')
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')

    await pressTile(driver, `[aria-label^="${upload.originalName}"]`)

    await waitSlider(driver, 'Match', 70)

    const matched = await waitPreviewChange(driver, original)

    assert(
      matched[0] - matched[2] > original[0] - original[2],
      `The preview ${matched.join()} is not closer to the orange picture than ${original.join()}`,
    )
    assert(
      !(await driver.evaluate(
        `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes('${DISCARD_TITLE}'))`,
      )),
      'Picking the picture asked to discard the grade',
    )

    await applyGrade(driver)

    const stack = await waitVersions(server, record.id, 2)
    const saved = await meanOfFile(server, stack.versions[1].file)

    assert(
      distance(saved, matched) <= PREVIEW_GAP,
      `The saved picture ${saved.join()} is not the preview ${matched.join()}`,
    )
  } finally {
    await removeImage(server, record.id)
    await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function saveLook(driver, server, name) {
  await clickWhenReady(driver, '[data-grade-save]')
  await driver.waitFor(
    `document.activeElement?.getAttribute('aria-label') === 'Look name'`,
    WAIT_MS,
    'the look name field',
  )
  await driver.type(name)
  await driver.pressKey('Enter')

  const look = await pollServer(async () => {
    const looks = await server.api('/api/grade-looks')

    return looks.find((entry) => entry.name === name) ?? null
  }, 'the saved look')

  await driver.waitFor(
    `document.querySelector('[data-grade-look="${look.id}"]')?.getAttribute('aria-pressed') === 'true'`,
    WAIT_MS,
    'the saved look in the row',
  )

  return look
}

async function looksCase(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const image = await seedImage(server, `e2e grade look ${stamp}`)
  const video = await seedVideo(server, `e2e grade paste ${stamp}`)
  const name = `Look ${stamp}`
  let look = null

  try {
    await openViewer(context, { tab: 'Image', itemId: savedOutput(image).id })
    await openGrade(driver)
    await typeSlider(driver, 'Contrast', 25)
    await typeSlider(driver, 'Warmth', -40)
    look = await saveLook(driver, server, name)

    await driver.click('[data-grade-copy]')
    await discardGrade(driver)
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-details-panel]')`,
      WAIT_MS,
      'the viewer to close',
    )

    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await openTile(driver, video.id)

    const original = await openGrade(driver)

    await driver.click('[data-grade-paste]')
    await waitSlider(driver, 'Contrast', 25)
    await waitSlider(driver, 'Warmth', -40)
    await waitPreviewChange(driver, original)
    await driver.waitFor(
      `document.querySelector('[data-grade-look-name]')?.innerText === ${JSON.stringify(name)}`,
      WAIT_MS,
      'the saved look on the clip',
    )

    await chooseLook(driver, 'original')
    await waitSlider(driver, 'Contrast', 0)
    await chooseLook(driver, look.id)
    await waitSlider(driver, 'Contrast', 25)
  } finally {
    if (look !== null) {
      await server.api(`/api/grade-looks/${look.id}`, { method: 'DELETE' }).catch(() => null)
    }

    await removeImage(server, image.id)
    await removeVideo(server, video.id)
  }
}

async function uploadCase(context) {
  const { driver, server } = context
  const upload = await uploadFile(server, {
    name: `e2e-grade-${String(Date.now())}.png`,
    type: 'image/png',
    bytes: await solidPng({ r: 90, g: 110, b: 130 }),
  })
  let created = null

  try {
    const before = await server.api('/api/images')
    const known = new Set(before.items.map((item) => item.id))

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.click('[data-image-prompt-bar] [data-model-chip]')
    await clickWhenReady(driver, '[data-tool-picker-row="grade"]')
    await clickWhenReady(
      driver,
      '[data-image-prompt-bar][data-tool-mode="grade"] [data-tool-bar-input]',
    )
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label*="${upload.originalName}"]')`,
      WAIT_MS,
      'the uploaded picture',
    )
    await clickLabelPrefix(driver, upload.originalName)
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-tool-bar-primary]')?.disabled === false`,
      WAIT_MS,
      'the tool button',
    )
    await driver.click('[data-image-prompt-bar] [data-tool-bar-primary]')

    const original = await waitEditor(driver)

    await chooseLook(driver, 'warm')
    await waitPreviewChange(driver, original)
    await applyGrade(driver)

    created = await pollServer(async () => {
      const page = await server.api('/api/images')
      const added = page.items.filter((item) => !known.has(item.id))

      assert(added.length < 2, `Grade made ${String(added.length)} items from one upload`)

      return added[0] ?? null
    }, 'the new item')

    const stack = await waitVersions(server, created.id, 2)

    assert(stack.coverId === stack.versions[1].id, 'The new item does not show the grade')
    await driver.waitFor(
      `window.__e2e.exists('${tileOf(savedOutput(created).id)}')`,
      WAIT_MS,
      'the new card',
    )
  } finally {
    if (created !== null) {
      await removeImage(server, created.id)
    }

    await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

function waitCover(server, recordId, versionId) {
  return pollServer(async () => {
    const stack = await versionsOf(server, recordId)

    return stack.coverId === versionId ? stack : null
  }, 'the version on show')
}

async function resetCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e grade reset ${String(Date.now())}`)
  const output = savedOutput(record)

  try {
    await openViewer(context, { tab: 'Image', itemId: output.id })
    await openGrade(driver)
    await chooseLook(driver, 'cool')
    await applyGrade(driver)

    const { versions } = await waitVersions(server, record.id, 2)
    const [root, graded] = versions

    await clickWhenReady(driver, '[data-reset-original]')
    await waitCover(server, record.id, root.id)
    await driver.waitFor(
      `!window.__e2e.exists('[data-reset-original]')`,
      WAIT_MS,
      'the reset button to hide on the original',
    )

    await driver.waitFor(
      `(() => {
        const undo = [...document.querySelectorAll('[data-sonner-toast] button')].find((node) => node.innerText.trim() === 'Undo')
        if (undo === undefined) return false
        undo.click()
        return true
      })()`,
      WAIT_MS,
      'Undo',
    )
    await waitCover(server, record.id, graded.id)

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-details-panel]')`,
      WAIT_MS,
      'the viewer to close',
    )
    await driver.hover(tileOf(output.id))
    await driver.mouseClick(`${tileOf(output.id)} [aria-label="More actions"]`)
    await driver.waitFor(
      `(() => {
        const item = window.__e2e.all('[role="menu"] [role="menuitem"]').find((node) => node.innerText.trim() === 'Reset to original')
        if (item === undefined) return false
        item.click()
        return true
      })()`,
      WAIT_MS,
      'Reset to original in the card menu',
    )

    const stack = await waitCover(server, record.id, root.id)

    assert(stack.versions.length === 2, 'Reset to original removed a version')
  } finally {
    await removeImage(server, record.id)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/grade/**',
  'src/features/tools/grade/**',
  'src/features/history/actions/reset-original.ts',
  'src/features/history/list/HistoryModal*.tsx',
  'src/server/tools/grade/**',
  'tests/e2e/lib/grade.mjs',
]

export const gradeCases = [
  { name: 'grade/picture', run: imageCase },
  { name: 'grade/video-cancel', run: videoCase },
  { name: 'grade/leave', run: leaveCase },
  { name: 'grade/edit-again', run: regradeCase },
  { name: 'grade/match', run: matchCase },
  { name: 'grade/looks-copy', run: looksCase },
  { name: 'grade/upload', run: uploadCase },
  { name: 'grade/reset-original', run: resetCase },
]
