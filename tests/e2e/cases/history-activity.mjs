import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000
const STUDIO = 'main[data-landmark="studio-main"]:not([hidden])'
const PAGE_LIMIT = 2

function oldVersionAt() {
  return new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString()
}

async function addVersion(server, record) {
  const sourceVideo = record.output?.video

  if (sourceVideo === undefined) {
    throw new Error(`The seeded video ${record.id} has no saved output`)
  }

  const editId = randomUUID()
  const rootId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const editFile = `${editId}.mp4`
  const stack = {
    recordId: record.id,
    coverId: editId,
    versions: [
      {
        id: rootId,
        parentId: null,
        toolId: 'original',
        file: `videos/${record.id}.mp4`,
        width: 1280,
        height: 720,
        hasAlpha: false,
        label: 'Original',
        createdAt: oldVersionAt(),
        status: 'completed',
      },
      {
        id: editId,
        parentId: rootId,
        toolId: 'upscale',
        file: `edits/${record.id}/${editFile}`,
        width: 1280,
        height: 720,
        hasAlpha: false,
        label: 'Upscale 2x',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.copyFile(path.join(server.storageRoot, 'videos', sourceVideo), path.join(dir, editFile))
  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: editId }),
  })
}

function idsOf(records) {
  return records.map((record) => {
    return record.id
  })
}

async function deleteVideos(server, records) {
  await Promise.all(
    records.map((record) => {
      return server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => {
        return null
      })
    }),
  )
}

async function historyActivity(context) {
  const { driver, server } = context

  const oldest = await seedVideo(server, 'page oldest video')
  const tail = await seedVideo(server, 'page tail video')
  const second = await seedVideo(server, 'page second video')
  const latest = await seedVideo(server, 'page latest video')
  const seeded = [oldest, tail, second, latest]

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${oldest.id}')`,
      WAIT_MS,
      'the oldest video tile',
    )

    const first = await server.api(`/api/generations?limit=${String(PAGE_LIMIT)}`)
    const firstIds = idsOf(first.items)

    if (firstIds.includes(oldest.id)) {
      throw new Error(`The oldest record is already in the first page: ${JSON.stringify(firstIds)}`)
    }

    if (first.nextCursor === null) {
      throw new Error('The first page has no cursor to page with')
    }

    await addVersion(server, oldest)
    await driver.evaluate(`window.dispatchEvent(new Event('focus'))`)

    await driver.waitFor(
      `(() => {
        const tile = document.querySelector(${JSON.stringify(`${STUDIO} [data-landmark="history-tile"]`)})
        return tile?.getAttribute('data-demo-record') === ${JSON.stringify(oldest.id)}
      })()`,
      WAIT_MS,
      'the edited old record at the top',
    )

    const top = await driver.evaluate(`(() => {
      const tiles = window.__e2e.all(${JSON.stringify(`${STUDIO} [data-landmark="history-tile"]`)})
      return tiles.map((tile) => {
        return tile.getAttribute('data-demo-record')
      })
    })()`)

    if (top[0] !== oldest.id) {
      throw new Error(`The edited record is not first: ${JSON.stringify(top)}`)
    }

    const head = await server.api('/api/generations?limit=1')
    const next = await server.api(
      `/api/generations?limit=10&cursor=${encodeURIComponent(first.nextCursor)}`,
    )
    const nextIds = idsOf(next.items)
    const repeated = nextIds.filter((id) => {
      return firstIds.includes(id)
    })

    if (head.items[0]?.id !== oldest.id) {
      throw new Error(
        `The feed head is not the edited record: ${JSON.stringify(idsOf(head.items))}`,
      )
    }

    if (repeated.length > 0) {
      throw new Error(`A page repeated ${JSON.stringify(repeated)} across the move`)
    }

    if (!nextIds.includes(tail.id)) {
      throw new Error(`A page skipped ${JSON.stringify(nextIds)} after the move`)
    }

    if (nextIds.includes(latest.id) || nextIds.includes(second.id)) {
      throw new Error(`A moved page repeated a first-page record: ${JSON.stringify(nextIds)}`)
    }
  } finally {
    await deleteVideos(server, seeded)
  }
}

async function captureCardImages(driver, ids) {
  const captured = await driver.evaluate(`((ids) => {
    window.__moveCards = {}
    const sources = {}
    for (const id of ids) {
      const image = document.querySelector('#history-item-' + id + ' [data-player-root] img')
      if (!(image instanceof HTMLImageElement)) return null
      window.__moveCards[id] = image
      sources[id] = image.getAttribute('src')
    }
    return sources
  })(${JSON.stringify(ids)})`)

  if (captured === null) {
    throw new Error(`Could not capture the card images for ${JSON.stringify(ids)}`)
  }

  return captured
}

async function cardImageProblems(driver, ids, sources) {
  return driver.evaluate(
    `(({ ids, sources }) => {
      const problems = []
      for (const id of ids) {
        const image = document.querySelector('#history-item-' + id + ' [data-player-root] img')
        const kept = window.__moveCards[id]
        if (image !== kept) {
          problems.push(id + ': image node changed')
          continue
        }
        const before = new URL(sources[id], location.origin)
        const after = new URL(image.getAttribute('src') ?? '', location.origin)
        if (after.pathname !== before.pathname || after.searchParams.get('v') !== before.searchParams.get('v')) {
          problems.push(id + ': src ' + String(image.getAttribute('src')) + ' expected same record as ' + sources[id])
        }
      }
      return problems
    })({ ids: ${JSON.stringify(ids)}, sources: ${JSON.stringify(sources)} })`,
  )
}

async function waitForLoadedCards(driver, ids) {
  await driver.waitFor(
    `(() => {
      const ids = ${JSON.stringify(ids)}
      return ids.every((id) => {
        const image = document.querySelector('#history-item-' + id + ' [data-player-root] img')
        return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
      })
    })()`,
    WAIT_MS,
    'every seeded card image to load',
  )
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function readCardSources(driver, ids) {
  return driver.evaluate(`((ids) => {
    const sources = {}
    for (const id of ids) {
      const image = document.querySelector('#history-item-' + id + ' [data-player-root] img')
      if (!(image instanceof HTMLImageElement)) return null
      sources[id] = image.getAttribute('src')
    }
    return sources
  })(${JSON.stringify(ids)})`)
}

async function waitForFeedWidth(driver, label) {
  const view = label.toLowerCase()

  await driver.waitFor(
    `(() => {
      const feed = document.querySelector('[data-feed-view="${view}"]')
      if (feed === null) return false
      const measured = feed.getAttribute('data-grid-width')
      if (measured === null) return true
      const style = getComputedStyle(feed)
      const padding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
      const content = feed.getBoundingClientRect().width - padding
      return Math.abs(Number(measured) - content) <= 0.5
    })()`,
    WAIT_MS,
    `${label} feed width`,
  )
}

async function waitForStableView(driver, label, ids) {
  await waitForFeedWidth(driver, label)

  const deadline = Date.now() + WAIT_MS
  let previous = null
  let stableSince = Date.now()

  while (Date.now() < deadline) {
    const current = await readCardSources(driver, ids)

    if (current !== null && JSON.stringify(current) === JSON.stringify(previous)) {
      if (Date.now() - stableSince >= 500) {
        return
      }
    } else {
      previous = current
      stableSince = Date.now()
    }

    await sleep(100)
  }

  throw new Error(`${label} card images did not settle`)
}

async function moveKeepsCards(context) {
  const { driver, server } = context
  const oldest = await seedVideo(server, 'move oldest video')
  const tail = await seedVideo(server, 'move tail video')
  const second = await seedVideo(server, 'move second video')
  const latest = await seedVideo(server, 'move latest video')
  const seeded = [oldest, tail, second, latest]
  const ids = idsOf(seeded)
  const steps = [
    { label: 'Grid', moved: oldest, unchanged: [tail.id, second.id, latest.id] },
    { label: 'List', moved: tail, unchanged: [oldest.id, second.id, latest.id] },
    { label: 'Masonry', moved: second, unchanged: [oldest.id, tail.id, latest.id] },
  ]

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')

    for (const step of steps) {
      await setView(driver, step.label)
      await driver.waitFor(
        `(() => {
          const ids = ${JSON.stringify(ids)}
          return ids.every((id) => {
            return document.querySelector('#history-item-' + id) !== null
          })
        })()`,
        WAIT_MS,
        `${step.label} cards`,
      )
      await waitForLoadedCards(driver, ids)
      await driver.waitForIdle()
      await waitForStableView(driver, step.label, ids)

      const sources = await captureCardImages(driver, ids)
      const requests = new Map()
      const cached = new Set()
      const offStart = driver.on('Network.requestWillBeSent', (event) => {
        if (event.request.url.includes('/api/thumbs')) {
          requests.set(event.requestId, event.request.url)
        }
      })
      const offCached = driver.on('Network.requestServedFromCache', (event) => {
        cached.add(event.requestId)
      })

      try {
        await addVersion(server, step.moved)
        await driver.evaluate(`window.dispatchEvent(new Event('focus'))`)
        await driver.waitFor(
          `(() => {
            const first = document.querySelector(${JSON.stringify(`${STUDIO} [id^="history-item-"]`)})
            return first?.id === 'history-item-' + ${JSON.stringify(step.moved.id)}
          })()`,
          WAIT_MS,
          `${step.label} moved record at the top`,
        )
        await driver.waitFor(
          `(() => {
            const image = document.querySelector('#history-item-${step.moved.id} [data-player-root] img')
            return image instanceof HTMLImageElement && image.getAttribute('src') !== ${JSON.stringify(sources[step.moved.id])}
          })()`,
          WAIT_MS,
          `${step.label} moved record cover update`,
        )
        await driver.waitForIdle()

        const problems = await cardImageProblems(driver, step.unchanged, sources)
        const newRequests = [...requests].filter(([requestId, url]) => {
          if (cached.has(requestId)) return false
          return step.unchanged.some((id) => {
            return url.endsWith(sources[id])
          })
        })

        if (problems.length > 0) {
          throw new Error(`${step.label} move broke unchanged cards: ${JSON.stringify(problems)}`)
        }

        if (newRequests.length > 0) {
          throw new Error(
            `${step.label} move requested unchanged thumbs: ${JSON.stringify(newRequests)}`,
          )
        }

        console.log(
          `history ${step.label} move kept ${String(step.unchanged.length)} unchanged cards`,
        )
      } finally {
        offStart()
        offCached()
      }
    }
  } finally {
    await deleteVideos(server, seeded)
  }
}

export const widths = [1440]

export const globs = [
  'src/core/feed/history-filters.ts',
  'src/server/edits/record-summary.ts',
  'src/features/history/**',
]

export const historyActivityCases = [
  {
    name: 'history/activity-order',
    run: historyActivity,
  },
  {
    name: 'history/activity-move-stable',
    run: moveKeepsCards,
  },
]
