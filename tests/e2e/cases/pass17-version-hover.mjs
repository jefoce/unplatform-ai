import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { gotoTab, openApp, setView, tileClick } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const STAGE_MS = 2_000
const VERSION_COUNT = 7
const DETAILS_ROWS = '[role="dialog"] [data-edit-version]'

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function version(params) {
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

/**
 * Seeds one image with seven completed versions, cover on the last one.
 */
async function seedSevenVersions(server) {
  const record = await seedImage(server, `e2e hover versions ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const dir = path.join(server.storageRoot, 'edits', record.id)
  const versions = [
    version({
      id: randomUUID(),
      parentId: null,
      label: 'Original',
      file: `images/${output.file}`,
      width: output.width,
      height: output.height,
    }),
  ]

  await fs.mkdir(dir, { recursive: true })

  for (let index = 1; index < VERSION_COUNT; index += 1) {
    const id = randomUUID()
    const file = `${id}.png`

    await solidPng(path.join(dir, file), output, {
      r: 20 * index,
      g: 60,
      b: 255 - 20 * index,
    })
    versions.push(
      version({
        id,
        parentId: versions[index - 1].id,
        label: `Upscale ${String(index)}x`,
        file: `edits/${record.id}/${file}`,
        width: output.width,
        height: output.height,
      }),
    )
  }

  const coverId = versions[0].id

  await fs.writeFile(
    path.join(dir, 'stack.json'),
    JSON.stringify({ recordId: record.id, coverId, versions }),
  )
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId }),
  })

  return { record, coverId, ids: versions.map((entry) => entry.id) }
}

async function rowRects(driver) {
  return driver.evaluate(`(() => {
    return window.__e2e.all(${JSON.stringify(DETAILS_ROWS)}).map((row) => {
      const button = row.querySelector('[data-version-open]') ?? row
      const rowBox = row.getBoundingClientRect()
      const box = button.getBoundingClientRect()
      return {
        id: row.getAttribute('data-edit-version'),
        isCover: row.getAttribute('data-edit-cover') === 'true',
        rowTop: rowBox.top,
        rowBottom: rowBox.bottom,
        x: box.left + box.width / 2,
        top: box.top,
        bottom: box.bottom,
        y: box.top + box.height / 2,
      }
    })
  })()`)
}

async function stageId(driver) {
  return driver.evaluate(
    `document.querySelector('[role="dialog"] [data-version-stage]')?.getAttribute('data-version-stage') ?? null`,
  )
}

async function waitStage(driver, versionId) {
  const deadline = Date.now() + STAGE_MS

  while (Date.now() < deadline) {
    if ((await stageId(driver)) === versionId) {
      return
    }

    await delay(20)
  }

  throw new Error(`The stage did not reach ${versionId}, it shows ${String(await stageId(driver))}`)
}

async function moveMouse(driver, x, y) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
}

/**
 * Records every stage version change inside the page, so a short fallback
 * between two pointer events is never missed by a slower CDP round trip.
 */
async function startStageLog(driver) {
  await driver.evaluate(`(() => {
    window.__stageLog = []
    const read = () => document.querySelector('[role="dialog"] [data-version-stage]')?.getAttribute('data-version-stage') ?? null
    const push = () => {
      const id = read()
      if (window.__stageLog.at(-1) !== id) {
        window.__stageLog.push(id)
      }
    }
    push()
    const dialog = document.querySelector('[role="dialog"]')
    new MutationObserver(push).observe(dialog, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-version-stage'],
    })
  })()`)
}

async function stageLog(driver) {
  return driver.evaluate('window.__stageLog ?? []')
}

async function hoverCase(context) {
  const { driver, server } = context
  const seeded = await seedSevenVersions(server)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.all('[aria-label="Open image details"]').length > 0`,
      WAIT_MS,
      'the image tile',
    )
    await tileClick(driver, 'Open image details')
    await driver.waitFor(
      `window.__e2e.all(${JSON.stringify(DETAILS_ROWS)}).length === ${String(VERSION_COUNT)}`,
      WAIT_MS,
      'the seven version rows',
    )

    const rows = await rowRects(driver)

    if (rows.length !== VERSION_COUNT || rows.some((row) => typeof row.id !== 'string')) {
      throw new Error(`The version rows are ${JSON.stringify(rows)}`)
    }

    for (let index = 1; index < rows.length; index += 1) {
      const gap = rows[index].rowTop - rows[index - 1].rowBottom

      if (Math.abs(gap) > 0.5) {
        throw new Error(
          `Rows ${String(index)} and ${String(index + 1)} leave a ${String(gap)}px gap`,
        )
      }
    }

    const coverState = await driver.evaluate(`(() => {
      const stateOf = (selector) => {
        const button = document.querySelector(selector + ' button[aria-label$=" as cover"]')
        return {
          pressed: button?.getAttribute('aria-pressed') === 'true',
          accent: button?.className.includes('text-accent') === true,
        }
      }
      return {
        cover: stateOf('[role="dialog"] [data-edit-version][data-edit-cover="true"]'),
        other: stateOf('[role="dialog"] [data-edit-version][data-edit-cover="false"]'),
      }
    })()`)

    if (coverState.cover.pressed !== true || coverState.cover.accent !== true) {
      throw new Error(`The cover button is not in the accent state: ${JSON.stringify(coverState)}`)
    }

    if (coverState.other.pressed !== false || coverState.other.accent !== false) {
      throw new Error(`A non-cover button shows the cover state: ${JSON.stringify(coverState)}`)
    }

    // Select the cover so a cleared hover has a visible row to fall back to.
    await driver.evaluate(
      `document.querySelector(${JSON.stringify(`${DETAILS_ROWS} [data-version-open]`)})?.click()`,
    )
    await waitStage(driver, seeded.coverId)

    const [first] = rows
    await moveMouse(driver, first.x, first.y)
    await waitStage(driver, first.id)
    await startStageLog(driver)

    for (let index = 1; index < rows.length; index += 1) {
      const gapY = (rows[index - 1].bottom + rows[index].top) / 2

      await moveMouse(driver, rows[index - 1].x, gapY)
      await delay(25)
      await moveMouse(driver, rows[index].x, rows[index].y)
      await waitStage(driver, rows[index].id)
    }

    const moveLog = await stageLog(driver)

    // The first entry is the cover row hovered before the log started.
    if (moveLog.slice(1).includes(seeded.coverId)) {
      throw new Error(`The stage fell back to the cover during the row move: ${moveLog.join(' ')}`)
    }

    // The hover survives a short leave and is replaced at once by the next row.
    const last = rows[rows.length - 1]
    const third = rows[2]
    const leaveStart = (await stageLog(driver)).length
    await moveMouse(driver, last.x + 400, last.y)
    await delay(40)
    await moveMouse(driver, third.x, third.y)
    await waitStage(driver, third.id)

    const leaveLog = (await stageLog(driver)).slice(leaveStart)

    if (leaveLog.includes(seeded.coverId)) {
      throw new Error(`The stage fell back to the cover within 120ms: ${leaveLog.join(' ')}`)
    }

    // After 120ms with no row hovered the selected version takes over again.
    await moveMouse(driver, third.x + 400, third.y)
    await waitStage(driver, seeded.coverId)
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/history/details/**', 'src/features/shared/**']

export const pass17VersionHoverCases = [
  {
    name: 'versions/pass17-hover',
    run: hoverCase,
  },
]
