import {
  captureDpr2,
  gotoTab,
  openApp,
  resetLocal,
  setView,
  waitForToastsToClear,
} from '../lib/dom.mjs'
import { assertFullyHittable } from '../lib/hit-test.mjs'
import { createVideoRecord, seedFailedVideo, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const GRID = 5
const RECORD_COUNT = 6
const WAIT_MS = 30_000
const VIEWS = ['Grid', 'Masonry', 'List']

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function tileOf(id) {
  return `#history-item-${id}`
}

async function settleFrames(driver) {
  await driver.evaluate(
    `new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve(true)
        })
      })
    })`,
  )
}

async function leavePointer(driver) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
  await delay(120)
}

async function resetFeedScroll(driver) {
  await driver.evaluate(`(() => {
    const feeds = [...document.querySelectorAll('[data-landmark="feed-scroll"]')]
    const feed = feeds.find((node) => {
      return node.getClientRects().length > 0
    })
    if (feed !== undefined) feed.scrollTop = 0
    return true
  })()`)
  await settleFrames(driver)
}

async function scrollTileIntoView(driver, selector) {
  const scrolled = await driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return false
    node.scrollIntoView({ block: 'center', inline: 'nearest' })
    return true
  })()`)

  if (!scrolled) {
    throw new Error(`No tile to scroll into view: ${selector}`)
  }

  await settleFrames(driver)
}

async function hoverTile(driver, selector) {
  await scrollTileIntoView(driver, selector)
  await driver.hover(selector)
  await settleFrames(driver)
}

async function waitForRevealed(driver, selector, label) {
  await driver.waitFor(
    `(() => {
      const targets = [...document.querySelectorAll(${JSON.stringify(selector)})]
      return targets.some((node) => {
        if (node.getClientRects().length === 0) return false
        if (node.closest('[inert]') !== null) return false
        const style = getComputedStyle(node)
        return style.pointerEvents !== 'none' && Number(style.opacity) > 0.99
      })
    })()`,
    WAIT_MS,
    label,
  )
}

function targetsExpression(entries) {
  const ids = entries.map((entry) => {
    return entry.id
  })

  return `(() => {
    const ids = ${JSON.stringify(ids)}
    const tiles = []
    for (const id of ids) {
      const node = document.querySelector('#history-item-' + id)
      if (node === null) continue
      const rect = node.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) continue
      tiles.push({ id, top: rect.top })
    }
    if (tiles.length === 0) return { tiles, first: null, later: null }
    const minTop = Math.min(...tiles.map((tile) => {
      return tile.top
    }))
    const first = tiles.find((tile) => {
      return Math.abs(tile.top - minTop) <= 2
    }) ?? null
    const later = tiles
      .filter((tile) => {
        return tile.top > minTop + 2
      })
      .sort((left, right) => {
        return left.top - right.top
      })[0] ?? null
    return { tiles, first, later }
  })()`
}

async function waitForTargets(driver, entries, label) {
  await driver.waitFor(
    `(() => {
      const result = ${targetsExpression(entries)}
      return result.first !== null && result.later !== null
    })()`,
    WAIT_MS,
    label,
  )

  const targets = await driver.evaluate(targetsExpression(entries))

  if (targets.first === null || targets.later === null) {
    throw new Error(`${label}: ${JSON.stringify(targets)}`)
  }

  return targets
}

async function buttonCentre(driver, tileSelector, label) {
  const point = await driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(tileSelector)})
    if (tile === null) return null
    const button = [...tile.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (button === undefined) return null
    const rect = button.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`)

  if (point === null) {
    throw new Error(`No ${label} button on ${tileSelector}`)
  }

  return point
}

async function clickPoint(driver, point) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: point.x,
    y: point.y,
    button: 'left',
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    clickCount: 1,
  })
}

async function assertActionIcons(driver, viewLabel, status, id) {
  const tileSelector = tileOf(id)
  const labels = status === 'failed' ? ['Regenerate'] : ['Like', 'Download', 'Reference']

  for (const label of labels) {
    const selector = `${tileSelector} button[aria-label="${label}"]`

    await waitForRevealed(driver, selector, `${viewLabel} ${status} ${label} icon`)
    await assertFullyHittable(driver, selector, {
      label: `${viewLabel} ${status} ${label} icon`,
    })
  }

  const menuSelector = `${tileSelector} [data-card-menu]`

  await waitForRevealed(driver, menuSelector, `${viewLabel} ${status} More actions icon`)
  await assertFullyHittable(driver, menuSelector, {
    label: `${viewLabel} ${status} More actions icon`,
  })
}

async function assertFailedPill(driver, id, label) {
  const selector = `${tileOf(id)} [data-status-pill]`

  await leavePointer(driver)
  await assertFullyHittable(driver, selector, { label: `${label} Failed pill` })

  const clicked = await driver.evaluate(`(() => {
    const pill = document.querySelector(${JSON.stringify(selector)})
    if (pill === null) return false
    const rect = pill.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    if (hit === null) return false
    let clicks = 0
    const listener = () => {
      clicks += 1
    }
    pill.addEventListener('click', listener)
    hit.click()
    pill.removeEventListener('click', listener)
    return clicks === 1
  })()`)

  if (!clicked) {
    throw new Error(`${label}: a click at the Failed pill centre did not reach the pill`)
  }

  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((node) => {
      return node.innerText.includes('Item details')
    })`,
    WAIT_MS,
    `${label}: the viewer opened from the Failed pill click`,
  )
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    `${label}: the viewer closed after the Failed pill click`,
  )
}

async function assertFailedButtons(driver, id, prompt) {
  const tileSelector = tileOf(id)
  const reusePoint = await buttonCentre(driver, tileSelector, 'Reuse')

  await clickPoint(driver, reusePoint)
  await driver.waitFor(
    `window.__e2e.promptText('[aria-label="Prompt"]')?.includes(${JSON.stringify(prompt)}) === true`,
    WAIT_MS,
    `${tileSelector}: the prompt loaded by Reuse`,
  )

  const detailsPoint = await buttonCentre(driver, tileSelector, 'Details')

  await clickPoint(driver, detailsPoint)
  await driver.waitFor(
    `window.__e2e.exists('[data-radix-popper-content-wrapper] pre')`,
    WAIT_MS,
    `${tileSelector}: the Details popover`,
  )
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[data-radix-popper-content-wrapper] pre')`,
    WAIT_MS,
    `${tileSelector}: the Details popover closed`,
  )
}

async function seedRecords(server, status) {
  const stamp = String(Date.now())

  if (status === 'pending') {
    const created = await Promise.all(
      Array.from({ length: RECORD_COUNT }, (_, index) => {
        return createVideoRecord(server, `e2e card hit pending ${String(index)} ${stamp}`)
      }),
    )

    return created.map((record, index) => {
      return {
        id: record.id,
        prompt: `e2e card hit pending ${String(index)} ${stamp}`,
        status,
      }
    })
  }

  const records = await Promise.all(
    Array.from({ length: RECORD_COUNT }, (_, index) => {
      const prompt = `e2e card hit ${status} ${String(index)} ${stamp}`

      if (status === 'failed') {
        return seedFailedVideo(server, prompt)
      }

      return seedVideo(server, prompt)
    }),
  )

  return records.map((record, index) => {
    return {
      id: record.id,
      prompt: `e2e card hit ${status} ${String(index)} ${stamp}`,
      status,
    }
  })
}

async function removeRecords(server, entries, status) {
  for (const entry of entries) {
    if (status === 'pending') {
      await server.api(`/api/generations/${entry.id}/cancel`, { method: 'POST' }).catch(() => null)
    }

    await server.api(`/api/generations/${entry.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function matrixCase(context, status) {
  const { driver, server, width } = context
  const entries = await seedRecords(server, status)
  const failures = []

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView])
    await gotoTab(driver, 'Video')

    for (const viewLabel of VIEWS) {
      await setView(driver, viewLabel)
      await resetFeedScroll(driver)

      const targets = await waitForTargets(
        driver,
        entries,
        `${status} tiles in first and later rows`,
      )

      console.log(
        `# card-hit ${String(width)} ${viewLabel} ${status} targets ${JSON.stringify(targets)}`,
      )

      for (const rowLabel of ['first', 'later']) {
        const target = targets[rowLabel]
        const label = `${viewLabel} ${status} ${rowLabel}`
        const tileSelector = tileOf(target.id)

        try {
          await hoverTile(driver, tileSelector)

          if (status === 'pending') {
            const hasCheckbox = await driver.evaluate(
              `document.querySelector(${JSON.stringify(`${tileSelector} [role="checkbox"]`)}) !== null`,
            )

            if (hasCheckbox) {
              throw new Error(`${label}: a pending card showed a selection checkbox`)
            }

            await assertFullyHittable(driver, `${tileSelector} [data-status-pill]`, {
              label: `${label} status pill`,
            })
          } else {
            const checkboxSelector = `${tileSelector} [role="checkbox"]`

            await waitForRevealed(driver, checkboxSelector, `${label} checkbox revealed`)
            await assertFullyHittable(driver, checkboxSelector, {
              grid: GRID,
              label: `${label} selection checkbox`,
            })

            if (rowLabel === 'first' && (status !== 'failed' || viewLabel !== 'List')) {
              await assertActionIcons(driver, viewLabel, status, target.id)
            }
          }

          console.log(`# card-hit ok ${String(width)} ${viewLabel} ${status} ${rowLabel}`)
        } catch (error) {
          failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`)
        }
      }

      if (status === 'failed' && viewLabel === 'Grid') {
        const first = targets.first
        const label = `Grid ${status} first`

        try {
          await scrollTileIntoView(driver, tileOf(first.id))
          await assertFailedPill(driver, first.id, label)
          await assertFailedButtons(
            driver,
            first.id,
            entries.find((entry) => {
              return entry.id === first.id
            }).prompt,
          )
        } catch (error) {
          failures.push(
            `${label} controls: ${error instanceof Error ? error.message : String(error)}`,
          )
        }
      }

      if (status === 'failed') {
        try {
          await hoverTile(driver, tileOf(targets.first.id))
          await waitForRevealed(
            driver,
            `${tileOf(targets.first.id)} [role="checkbox"]`,
            `${viewLabel} ${status} proof checkbox`,
          )
          await waitForToastsToClear(driver)
          await captureDpr2({
            driver,
            width,
            height: context.height,
            name: `card-hit-${status}-${viewLabel.toLowerCase()}-${String(width)}`,
          })
        } catch (error) {
          failures.push(
            `${viewLabel} ${status} proof: ${error instanceof Error ? error.message : String(error)}`,
          )
        }
      }
    }

    if (failures.length > 0) {
      throw new Error(`Card hit matrix failed for ${status}:\n${failures.join('\n')}`)
    }
  } finally {
    await removeRecords(server, entries, status)
    await resetLocal(driver, [STORAGE_KEYS.historyView]).catch(() => null)
  }
}

async function failedCase(context) {
  await matrixCase(context, 'failed')
}

async function completedCase(context) {
  await matrixCase(context, 'completed')
}

async function pendingCase(context) {
  await matrixCase(context, 'pending')
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/**']

export const historyCardHitCases = [
  {
    name: 'history/card-hit-failed',
    run: failedCase,
    needsSeed: false,
  },
  {
    name: 'history/card-hit-completed',
    run: completedCase,
    needsSeed: false,
  },
  {
    name: 'history/card-hit-pending',
    run: pendingCase,
    needsSeed: false,
    serverEnv: { E2E_SUBMIT_GRACE_MS: '20000' },
  },
]
