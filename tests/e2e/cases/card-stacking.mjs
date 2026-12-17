import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, resetLocal, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const CARD_COUNT = 4
const VIEW_KEY = STORAGE_KEYS.imageView

async function seedStack(server, record, output) {
  const rootId = randomUUID()
  const coverId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const file = `images/${output.file}`

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(
    path.join(dir, 'stack.json'),
    JSON.stringify({
      recordId: record.id,
      coverId,
      versions: [
        {
          id: rootId,
          parentId: null,
          toolId: 'original',
          file,
          width: output.width,
          height: output.height,
          hasAlpha: false,
          label: 'Original',
          createdAt: '2026-01-01T00:00:00.000Z',
          status: 'completed',
        },
        {
          id: coverId,
          parentId: rootId,
          toolId: 'upscale',
          file,
          width: output.width,
          height: output.height,
          hasAlpha: false,
          label: 'Upscale 2x',
          createdAt: '2026-01-01T00:00:00.000Z',
          status: 'completed',
        },
      ],
    }),
  )
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId }),
  })
}

async function cardStacking(context) {
  const { driver, server, width, height } = context
  const records = []

  for (let index = 0; index < CARD_COUNT; index += 1) {
    const record = await seedImage(
      server,
      `e2e card stacking ${String(index)} ${String(Date.now())}`,
    )
    const output = record.outputs.find((entry) => {
      return entry.status === 'saved'
    })

    if (output === undefined) {
      throw new Error('The seeded image has no saved output')
    }

    await seedStack(server, record, output)
    records.push(record)
  }

  try {
    await openApp(context)
    await driver.setViewport(width, height, 2)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.all('[data-landmark="feed-scroll"]').some((scroll) => {
        return scroll.getClientRects().length > 0 && scroll.querySelector('[data-edit-badge]') !== null
      })`,
      WAIT_MS,
      'a versioned card',
    )

    const point = await driver.evaluate(`(() => {
      const isVisible = (node) => {
        return node.getClientRects().length > 0
      }
      // Both studio feeds stay mounted, so only the visible image feed scrolls.
      const scroll = window.__e2e.all('[data-landmark="feed-scroll"]').find(isVisible)
      const island = window.__e2e.all('[data-landmark="workspace-island"]').find(isVisible)
      if (scroll === undefined || island === undefined) return null
      const max = scroll.scrollHeight - scroll.clientHeight
      for (let top = 0; top <= max; top += 2) {
        scroll.scrollTop = top
        const islandRect = island.getBoundingClientRect()
        const badge = [...scroll.querySelectorAll('[data-edit-badge]')].find((node) => {
          const rect = node.getBoundingClientRect()
          return rect.width > 0 && rect.right > islandRect.left && rect.left < islandRect.right && rect.bottom > islandRect.top && rect.top < islandRect.bottom
        })
        if (badge === undefined) continue
        const rect = badge.getBoundingClientRect()
        const left = Math.max(rect.left, islandRect.left)
        const right = Math.min(rect.right, islandRect.right)
        const topEdge = Math.max(rect.top, islandRect.top)
        const bottom = Math.min(rect.bottom, islandRect.bottom)
        return { x: (left + right) / 2, y: (topEdge + bottom) / 2, scrollTop: top }
      }
      return null
    })()`)

    if (point === null) {
      throw new Error('No card badge scrolls under the island header')
    }

    const hit = await driver.evaluate(`(() => {
      const element = document.elementFromPoint(${String(point.x)}, ${String(point.y)})
      if (element === null) return null
      return {
        isHeader: element.closest('[data-landmark="workspace-island"]') !== null,
        isBadge: element.closest('[data-edit-badge]') !== null,
      }
    })()`)

    if (hit === null || !hit.isHeader || hit.isBadge) {
      throw new Error(`Header hit test failed at badge point: ${JSON.stringify(hit)}`)
    }

    console.log(
      `# screenshot ${await driver.captureScreenshot(`r50-feed-stacking-${String(width)}`)}`,
    )
  } finally {
    for (const record of records) {
      await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
    }

    await resetLocal(driver, [VIEW_KEY]).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/**', 'src/features/workspace/**']

export const cardStackingCases = [
  {
    name: 'card/stacking-under-header',
    run: cardStacking,
  },
]
