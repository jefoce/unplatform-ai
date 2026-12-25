import fs from 'node:fs/promises'
import path from 'node:path'

import {
  clickGenerate,
  clickLabelPrefix,
  clickWhenReady,
  confirmDialog,
  gotoTab,
  openApp,
  pickerTab,
  setPrompt,
  setView,
  waitPicker,
} from '../lib/dom.mjs'
import {
  assert,
  openTile,
  pollServer,
  tileOf,
  uploadFile,
  versionsOf,
  waitVersions,
} from '../lib/grade.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000
const PANEL = '[data-generator-panel]'

function removeVideo(server, id) {
  return server.api(`/api/generations/${id}`, { method: 'DELETE' }).catch(() => null)
}

async function openVideoTab(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
}

async function chooseMode(driver, label) {
  await driver.clickText(label)
  await driver.waitFor(
    `window.__e2e.all('${PANEL} [role="tab"][aria-selected="true"]').some((node) => node.innerText.trim() === '${label}')`,
    WAIT_MS,
    `the ${label} mode`,
  )
}

/** Sends a History clip to Edit through its card menu. */
async function editFromCard(driver, itemId) {
  await driver.waitFor(`window.__e2e.exists('${tileOf(itemId)}')`, WAIT_MS, 'the clip card')
  await driver.hover(tileOf(itemId))
  await driver.mouseClick(`${tileOf(itemId)} [aria-label="More actions"]`)
  await driver.waitFor(
    `(() => {
      const item = window.__e2e.all('[role="menu"] [role="menuitem"]').find((node) => node.innerText.trim() === 'Edit video')
      if (item === undefined) return false
      item.click()
      return true
    })()`,
    WAIT_MS,
    'Edit video in the card menu',
  )
  await waitClip(driver)
}

function waitClip(driver) {
  return driver.waitFor(
    `window.__e2e.exists('[data-edit-clip] [aria-label="Preview video to edit"]')`,
    WAIT_MS,
    'the clip in the Edit slot',
  )
}

async function attachedRuns(server, recordId) {
  const { items } = await server.api('/api/generations?attached=1')

  return items.filter((item) => {
    return item.attachedTo.recordId === recordId
  })
}

async function historyCase(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const record = await seedVideo(server, `e2e edit source ${stamp}`)

  try {
    await openVideoTab(context)

    const before = await server.api('/api/generations')

    await editFromCard(driver, record.id)
    await setPrompt(driver, `make it night ${stamp}`)
    await clickGenerate(driver)

    const stack = await waitVersions(server, record.id, 2)
    const [root, edited] = stack.versions

    assert(edited.toolId === 'edit', `The new version comes from ${edited.toolId}`)
    assert(edited.parentId === root.id, 'The edit does not descend from the original')

    const after = await server.api('/api/generations')

    assert(
      after.items.length === before.items.length,
      'The edit of a History clip made a second History item',
    )

    await openTile(driver, record.id)
    await clickWhenReady(driver, `[data-edit-version="${edited.id}"] [data-version-open]`)
    await driver.waitFor(
      `document.querySelector('[data-details-panel]')?.innerText.includes('make it night ${stamp}')`,
      WAIT_MS,
      'the prompt of the edit in the details',
    )
    await clickWhenReady(driver, `[data-edit-version="${root.id}"] [data-version-open]`)
    await driver.waitFor(
      `document.querySelector('[data-details-panel]')?.innerText.includes('e2e edit source ${stamp}')`,
      WAIT_MS,
      'the prompt of the original in the details',
    )
  } finally {
    await removeVideo(server, record.id)
  }
}

/**
 * An mp4 with an extra empty box at the end. It plays the same, but counts as another file.
 */
async function otherClip(server, record) {
  const bytes = await fs.readFile(path.join(server.storageRoot, 'videos', `${record.id}.mp4`))
  const box = Buffer.from([0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65])

  return Buffer.concat([bytes, box])
}

async function uploadCase(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const record = await seedVideo(server, `e2e edit upload ${stamp}`)
  const upload = await uploadFile(server, {
    name: `e2e-edit-${stamp}.mp4`,
    type: 'video/mp4',
    bytes: await otherClip(server, record),
  })
  const prompt = `add snow ${stamp}`
  let created = null

  try {
    await openVideoTab(context)
    await chooseMode(driver, 'Edit')
    await clickWhenReady(driver, '[data-edit-clip] [aria-label="Video to edit"]')
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await driver.waitFor(
      `window.__e2e.all('[aria-label]').some((node) => node.getAttribute('aria-label').startsWith('${upload.originalName}'))`,
      WAIT_MS,
      'the uploaded clip',
    )
    await clickLabelPrefix(driver, upload.originalName)
    await waitClip(driver)
    await setPrompt(driver, prompt)
    await clickGenerate(driver)

    created = await pollServer(async () => {
      const { items } = await server.api('/api/generations')
      const found = items.find((item) => {
        return item.input.prompt === prompt
      })

      return found?.status === 'completed' ? found : null
    }, 'the edited upload')

    assert(created.attachedTo === undefined, 'The edit of an upload went into another item')
    assert(created.input.editSource === upload.id, 'The new item lost its source clip')
    assert(
      (await versionsOf(server, record.id)).versions.length < 2,
      'The edit of an upload changed the History clip',
    )
    await driver.waitFor(
      `window.__e2e.exists('${tileOf(created.id)}')`,
      WAIT_MS,
      'the card of the edited upload',
    )
  } finally {
    if (created !== null) {
      await removeVideo(server, created.id)
    }

    await removeVideo(server, record.id)
    await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

function waitFailedRun(server, recordId, previousId) {
  return pollServer(async () => {
    const runs = await attachedRuns(server, recordId)
    const [run] = runs

    if (run === undefined || run.id === previousId || run.status !== 'failed') {
      return null
    }

    assert(runs.length === 1, `The clip has ${String(runs.length)} open edits`)

    return run
  }, 'the failed edit')
}

function waitFailedRow(driver, runId) {
  return driver.waitFor(
    `document.querySelector('[data-details-panel] [data-edit-run="${runId}"]')?.dataset.editStatus === 'failed'`,
    WAIT_MS,
    'the failed edit in the version list',
  )
}

async function failedCase(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const record = await seedVideo(server, `e2e edit retry ${stamp}`)

  try {
    await openVideoTab(context)
    await editFromCard(driver, record.id)
    await setPrompt(driver, `[fail] make it rain ${stamp}`)
    await clickGenerate(driver)

    const failed = await waitFailedRun(server, record.id, null)

    await openTile(driver, record.id)
    await waitFailedRow(driver, failed.id)
    await driver.waitFor(
      `document.querySelector('[data-edit-run="${failed.id}"]').innerText.includes('Mock failure')`,
      WAIT_MS,
      'the error of the failed edit',
    )

    await driver.clickLabel('Retry Edit')
    await confirmDialog(driver, 'Regenerate?', 'Regenerate')

    // The mock fails this prompt again, so the retry shows as a new failed run in its place.
    const retried = await waitFailedRun(server, record.id, failed.id)

    await waitFailedRow(driver, retried.id)
    assert(
      !(await driver.evaluate(`window.__e2e.exists('[data-edit-run="${failed.id}"]')`)),
      'The first failed run is still in the list',
    )

    await driver.clickLabel('Dismiss Edit')
    await driver.waitFor(
      `!window.__e2e.exists('[data-edit-run="${retried.id}"]')`,
      WAIT_MS,
      'the dismissed edit to go away',
    )
    assert((await attachedRuns(server, record.id)).length === 0, 'Dismiss kept the failed run')
    assert(
      (await versionsOf(server, record.id)).versions.length < 2,
      'A failed edit saved a version',
    )
  } finally {
    await removeVideo(server, record.id)
  }
}

function modelOf(driver) {
  return driver.evaluate(
    `document.querySelector('${PANEL} [data-model-chip]')?.innerText.trim() ?? null`,
  )
}

/** Picks another model than the current one and returns what the panel shows then. */
async function chooseOtherModel(driver) {
  const before = await modelOf(driver)

  await driver.click(`${PANEL} [data-model-chip]`)
  await driver.waitFor(
    `(() => {
      const rows = window.__e2e.all('[data-radix-popper-content-wrapper] [data-demo-model]:not([data-tool-picker-row])')
      const row = rows.find((node) => {
        const title = node.innerText.trim().split('\\n')[0]
        return node.getAttribute('aria-disabled') !== 'true' && !node.disabled && !${JSON.stringify(before)}.includes(title)
      })
      if (row === undefined) return false
      row.click()
      return true
    })()`,
    WAIT_MS,
    'another model',
  )
  await waitModel(driver, before, false)

  return modelOf(driver)
}

function waitModel(driver, model, isSame = true) {
  const operator = isSame ? '===' : '!=='

  return driver.waitFor(
    `document.querySelector('${PANEL} [data-model-chip]')?.innerText.trim() ${operator} ${JSON.stringify(model)}`,
    WAIT_MS,
    isSame ? `the model ${model}` : 'the picked model',
  )
}

function waitPromptText(driver, text) {
  return driver.waitFor(
    `(document.querySelector('${PANEL} [contenteditable="true"]')?.innerText ?? '').trim() === ${JSON.stringify(text)}`,
    WAIT_MS,
    `the prompt "${text}"`,
  )
}

async function modesCase(context) {
  const { driver } = context

  await openVideoTab(context)
  await chooseMode(driver, 'Frames')

  const framesModel = await chooseOtherModel(driver)

  await setPrompt(driver, 'frames text')
  await chooseMode(driver, 'Edit')
  await waitModel(driver, framesModel, false)

  const editModel = await chooseOtherModel(driver)

  await setPrompt(driver, 'edit text')

  await chooseMode(driver, 'References')
  await waitModel(driver, framesModel)
  await waitPromptText(driver, '')

  await chooseMode(driver, 'Frames')
  await waitModel(driver, framesModel)
  await waitPromptText(driver, 'frames text')

  await chooseMode(driver, 'Edit')
  await waitModel(driver, editModel)
  await waitPromptText(driver, 'edit text')

  await driver.reload()
  await driver.waitFor(`window.__e2e.exists('${PANEL}')`, WAIT_MS, 'the panel after a reload')
  await waitModel(driver, editModel)
  await waitPromptText(driver, 'edit text')
  await chooseMode(driver, 'Frames')
  await waitModel(driver, framesModel)
  await waitPromptText(driver, 'frames text')
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/video-edit/**',
  'src/features/generator/edit/**',
  'src/features/generator/store/**',
  'src/features/history/edit-runs/**',
  'src/server/jobs/video-edit-result.ts',
  'src/server/services/edit-*.ts',
  'tests/e2e/lib/grade.mjs',
]

export const videoEditCases = [
  { name: 'video-edit/history', run: historyCase },
  { name: 'video-edit/upload', run: uploadCase },
  { name: 'video-edit/failed-retry', run: failedCase },
  { name: 'video-edit/modes', run: modesCase, fresh: true },
]
