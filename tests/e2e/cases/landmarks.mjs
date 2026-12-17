import fs from 'node:fs/promises'

import { gotoTab, openApp, resetLocal } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const FIXTURE_URL = new URL('../../fixtures/landmarks.json', import.meta.url)
const IMAGE_VIEW_STORE = STORAGE_KEYS.imageView
const TOLERANCE = 2
/**
 * The two landmarks whose box width follows the bundled Inter advance. Anchor
 * each to its text-free edge so font subpixel width stays out of the check.
 * generate-action sits at the right of the row, image-controls at the left.
 */
const ANCHOR_FIELDS = new Map([
  ['generate-action', ['right', 'y', 'height']],
  ['image-controls', ['x', 'y', 'height']],
])
const ALL_FIELDS = ['x', 'y', 'width', 'height']
const SETTLE_TIMEOUT = 20_000

let recorded = null

/**
 * Orders fixture entries by landmark name, then by page width.
 */
function byNameAndWidth(left, right) {
  if (left.name !== right.name) {
    return left.name < right.name ? -1 : 1
  }

  return left.pageWidth - right.pageWidth
}

async function readFixture() {
  const contents = await fs.readFile(FIXTURE_URL, 'utf8')

  return JSON.parse(contents)
}

/**
 * Merges the measurement for one width into the recorded fixture.
 */
async function recordBoxes(width, entries) {
  const previous = recorded ?? []

  recorded = [
    ...previous.filter((entry) => entry.pageWidth !== width),
    ...entries.map((entry) => {
      return { ...entry, pageWidth: width }
    }),
  ].sort(byNameAndWidth)

  await fs.writeFile(FIXTURE_URL, `${JSON.stringify(recorded, null, 2)}\n`)
}

/**
 * Fields compared for one entry. Anchored entries drop the width, and the
 * right-anchored button measures its fixed right edge instead of the left.
 */
function fieldsOf(name) {
  return ANCHOR_FIELDS.get(name) ?? ALL_FIELDS
}

/**
 * A plain field, or the right edge for the anchored generate button.
 */
function edgeOf(entry, field) {
  if (field === 'right') {
    return entry.x + entry.width
  }

  return entry[field]
}

/**
 * Tolerance for one entry: a recorded `tolerance`, else the 2 px default.
 */
function toleranceOf(entry) {
  if (typeof entry.tolerance === 'number') {
    return entry.tolerance
  }

  return TOLERANCE
}

/**
 * Every landmark box whose position differs from the fixture by more than its
 * tolerance.
 */
export function compareBoxes(actual, expected, width) {
  const lines = []
  const actualByKey = new Map(
    actual.map((entry) => {
      return [`${entry.name}@${String(width)}`, entry]
    }),
  )

  for (const target of expected) {
    const key = `${target.name}@${String(target.pageWidth)}`
    const observed = actualByKey.get(key)

    if (observed === undefined) {
      lines.push(`${key}: missing`)
      continue
    }

    const tolerance = toleranceOf(target)

    for (const field of fieldsOf(target.name)) {
      const expectedValue = edgeOf(target, field)
      const observedValue = edgeOf(observed, field)

      if (Math.abs(observedValue - expectedValue) > tolerance) {
        lines.push(
          `${key} ${field}: expected ${String(expectedValue)} actual ${String(observedValue)}`,
        )
      }
    }

    actualByKey.delete(key)
  }

  for (const key of actualByKey.keys()) {
    lines.push(`${key}: unexpected`)
  }

  return lines
}

/**
 * Waits for fonts, tile image and transitions before reading any box.
 */
async function settle(driver) {
  const tile = 'main[data-landmark="studio-main"]:not([hidden]) [data-landmark="history-tile"] img'

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tile)})`,
    SETTLE_TIMEOUT,
    'the landmark tile image',
  )

  await driver.waitFor(
    `(() => {
      if (document.fonts.status !== 'loaded') return false
      const image = document.querySelector(${JSON.stringify(tile)})
      if (image === null || !image.complete || image.naturalWidth === 0) return false
      return document.getAnimations().every((animation) => animation.playState !== 'running')
    })()`,
    SETTLE_TIMEOUT,
    'the layout to settle',
  )
}

async function landmarksHold(context) {
  const { driver, width } = context

  await context.fixture('savedImage')
  await openApp(context)
  await resetLocal(driver, [IMAGE_VIEW_STORE])
  await gotoTab(driver, 'Image')
  await settle(driver)

  const measured = await driver.evaluate(`(() => {
    const round = (value) => Math.round(value * 100) / 100
    const seen = new Map()
    for (const element of document.querySelectorAll('[data-landmark]')) {
      if (element.getClientRects().length === 0) continue
      const name = element.getAttribute('data-landmark')
      if (seen.has(name)) continue
      const rect = element.getBoundingClientRect()
      seen.set(name, {
        name,
        x: round(rect.x),
        y: round(rect.y),
        width: round(rect.width),
        height: round(rect.height),
      })
    }
    const entries = [...seen.values()]
    const offscreen = entries
      .filter((entry) => {
        return (
          entry.x < 0 ||
          entry.y < 0 ||
          entry.x + entry.width > innerWidth + 1 ||
          entry.y + entry.height > innerHeight + 1
        )
      })
      .map((entry) => entry.name)
    return { entries, offscreen }
  })()`)

  if (measured.offscreen.length > 0) {
    throw new Error(
      `Landmarks outside the first viewport at ${String(width)}px: ${measured.offscreen.join(', ')}`,
    )
  }

  if (process.env.E2E_RECORD === '1') {
    await recordBoxes(width, measured.entries)
    return
  }

  const expected = (await readFixture()).filter((entry) => entry.pageWidth === width)

  if (expected.length === 0) {
    throw new Error(`No landmark fixture entries for ${String(width)}px. Record the fixture first.`)
  }

  const lines = compareBoxes(measured.entries, expected, width)

  if (lines.length > 0) {
    throw new Error(`Landmark boxes moved at ${String(width)}px:\n${lines.join('\n')}`)
  }
}

export const widths = [1280, 1440, 1728, 2560]

export const globs = [
  'src/features/studio/**',
  'src/features/workspace/**',
  'src/features/image-generator/**',
  'src/features/generator/**',
  'src/features/media-picker/**',
  'src/features/history/**',
  'src/app/globals.css',
]

export const landmarkCases = [
  {
    name: 'landmarks/boxes-hold',
    run: landmarksHold,
    needsSeed: false,
    fresh: true,
  },
]
