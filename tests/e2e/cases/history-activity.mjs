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
  const editId = randomUUID()
  const rootId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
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
        file: `edits/${record.id}/${editId}.png`,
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

  const oldest = await seedVideo(server, 'round44 oldest video')
  const tail = await seedVideo(server, 'round44 tail video')
  const second = await seedVideo(server, 'round44 second video')
  const latest = await seedVideo(server, 'round44 latest video')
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
]
