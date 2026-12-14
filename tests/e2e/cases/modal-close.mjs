import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000
const LONG_TASK_LIMIT_MS = 200
const CLOSE_WINDOW_MS = 1_000
const MAX_CLOSE_FRAMES = 2

function tileSelector(id, label) {
  return `#history-item-${id} [aria-label="${label}"]`
}

function savedOutput(record) {
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  return output
}

async function openDialog(driver, context, itemId, label) {
  await openApp(context)
  await gotoTab(driver, label === 'Open video details' ? 'Video' : 'Image')
  await setView(driver, 'Grid')

  const selector = tileSelector(itemId, label)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(selector)})`,
    WAIT_MS,
    'the record tile',
  )
  await driver.click(selector)

  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')

  if (label === 'Open video details') {
    await driver.waitFor(`window.__e2e.exists('[role="dialog"] video')`, WAIT_MS, 'the video')
  } else {
    await driver.waitFor(
      `[...document.querySelectorAll('[role="dialog"] img')].some((node) => node.getAttribute('aria-hidden') !== 'true' && node.complete && node.naturalWidth > 0)`,
      WAIT_MS,
      'the viewer image',
    )
  }
}

async function measureClose(driver, context, name) {
  await driver.evaluate(`(() => {
    window.__closeProbe = new Promise((resolve) => {
      const close = document.querySelector('[role="dialog"] [aria-label="Close"]')
      if (close === null) {
        resolve({ error: 'Missing close button' })
        return
      }
      close.dataset.closeProbe = '1'
      let clickAt = null
      let removedAt = null
      let removedFrame = null
      let frame = 0
      const tasks = []
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          tasks.push({ startTime: entry.startTime, duration: entry.duration })
        }
      })
      observer.observe({ entryTypes: ['longtask'] })
      const isDialogOpen = () => document.querySelector('[role="dialog"]') !== null
      const checkGone = () => {
        if (removedAt === null && !isDialogOpen()) {
          removedAt = performance.now()
          removedFrame = frame
        }
      }
      const mutations = new MutationObserver(checkGone)
      mutations.observe(document.body, { childList: true, subtree: true })
      close.addEventListener('click', () => {
        clickAt = performance.now()
        frame = 0
        const tick = () => {
          frame += 1
          checkGone()
          if (removedAt === null && frame < ${String(MAX_CLOSE_FRAMES)}) {
            requestAnimationFrame(tick)
          }
        }
        requestAnimationFrame(tick)
        setTimeout(() => {
          checkGone()
          observer.disconnect()
          mutations.disconnect()
          const inWindow = tasks.filter((entry) => {
            return entry.startTime >= clickAt && entry.startTime <= clickAt + ${String(CLOSE_WINDOW_MS)}
          })
          resolve({
            elapsedMs: removedAt === null ? null : removedAt - clickAt,
            removedFrame,
            maxLongTaskMs: inWindow.reduce((max, entry) => {
              return Math.max(max, entry.duration)
            }, 0),
          })
        }, ${String(CLOSE_WINDOW_MS + 100)})
      }, { capture: true, once: true })
    })
  })()`)

  await driver.mouseClick('[aria-label="Close"][data-close-probe="1"]')

  const result = await driver.evaluate(`window.__closeProbe`)

  if (result.error !== undefined) {
    throw new Error(result.error)
  }

  if (result.elapsedMs === null || result.removedFrame === null) {
    throw new Error(`The ${name} viewer was still open after ${String(CLOSE_WINDOW_MS)} ms`)
  }

  if (result.removedFrame > MAX_CLOSE_FRAMES) {
    throw new Error(
      `The ${name} viewer left after ${String(result.removedFrame)} frames (${String(result.elapsedMs)} ms)`,
    )
  }

  if (result.maxLongTaskMs > LONG_TASK_LIMIT_MS) {
    throw new Error(
      `The ${name} viewer close left a ${String(Math.round(result.maxLongTaskMs))} ms long task`,
    )
  }
}

async function imageClose(context) {
  const { server } = context
  const record = await seedImage(server, `e2e image close ${String(Date.now())}`)
  const output = savedOutput(record)

  try {
    await openDialog(context.driver, context, output.id, 'Open image details')
    await measureClose(context.driver, context, 'image')
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function videoClose(context) {
  const { server } = context
  const record = await seedVideo(server, `e2e video close ${String(Date.now())}`)

  try {
    await openDialog(context.driver, context, record.id, 'Open video details')
    await measureClose(context.driver, context, 'video')
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function seedMaskStack(server) {
  const record = await seedImage(server, `e2e mask viewer ${String(Date.now())}`)
  const output = savedOutput(record)
  const rootId = randomUUID()
  const maskId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const maskFile = `${maskId}.png`
  await fs.mkdir(dir, { recursive: true })
  await fs.copyFile(path.join(server.storageRoot, 'images', output.file), path.join(dir, maskFile))
  const stack = {
    recordId: record.id,
    coverId: maskId,
    versions: [
      {
        id: rootId,
        parentId: null,
        toolId: 'original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0)).toISOString(),
        status: 'completed',
      },
      {
        id: maskId,
        parentId: rootId,
        toolId: 'mask',
        file: `edits/${record.id}/${maskFile}`,
        width: output.width,
        height: output.height,
        hasAlpha: true,
        label: 'Mask edit',
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 1)).toISOString(),
        status: 'completed',
      },
    ],
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: maskId }),
  })

  return { record, itemId: output.id }
}

async function maskVersionClose(context) {
  const { server } = context
  const seeded = await seedMaskStack(server)

  try {
    await openDialog(context.driver, context, seeded.itemId, 'Open image details')
    await measureClose(context.driver, context, 'mask-version')
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/history/**', 'src/ui/Modal.tsx']

export const modalCloseCases = [
  {
    name: 'history/modal-close-image',
    run: imageClose,
  },
  {
    name: 'history/modal-close-video',
    run: videoClose,
  },
  {
    name: 'history/modal-close-mask-version',
    run: maskVersionClose,
  },
]
