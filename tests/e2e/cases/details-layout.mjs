import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, resetLocal, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 20_000
const VERSION_COUNT = 6
const PROMPT_LEAD = 'For the target video, a winter evening'

const LONG_PROMPT = `${PROMPT_LEAD} with warm glowing fairy lights, shot on an ARRI Alexa Mini LF with a Cooke S4/i 32mm lens. integrated_multimodal_description: the subject wears a stylized cartoon fox mask over the head and raises a free left hand toward the side palm. Keep everything outside the marked areas unchanged.`

async function seedVersions(server, record) {
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const ids = Array.from({ length: VERSION_COUNT }, () => {
    return randomUUID()
  })
  const versions = ids.map((id, index) => {
    return {
      id,
      parentId: index === 0 ? null : ids[index - 1],
      toolId: 'upscale',
      file: `videos/${record.id}.mp4`,
      width: 1280,
      height: 720,
      hasAlpha: false,
      label: index === 0 ? 'Original' : `Edit ${String(index + 1)}`,
      createdAt: '2026-01-01T00:00:00.000Z',
      status: 'completed',
    }
  })

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(
    path.join(dir, 'stack.json'),
    JSON.stringify({ recordId: record.id, coverId: ids[0], versions }),
  )
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: ids[0] }),
  })
}

function measureExpression(scope) {
  return `(() => {
    const panel = document.querySelector(${JSON.stringify(`${scope} [data-details-panel]`)})
    if (panel === null) return null
    const footer = panel.querySelector('[data-details-footer]')
    const prompt = panel.querySelector('[data-details-prompt]')
    const list = panel.querySelector('[data-edit-strip] ul')
    if (footer === null || prompt === null) return null
    const panelRect = panel.getBoundingClientRect()
    const footerRect = footer.getBoundingClientRect()
    const paddingBottom = parseFloat(getComputedStyle(panel).paddingBottom)
    const showMore = [...panel.querySelectorAll('button')].some((button) => {
      return button.textContent.trim() === 'Show more'
    })
    const listRect = list === null ? null : list.getBoundingClientRect()
    return {
      footerGap: panelRect.bottom - paddingBottom - footerRect.bottom,
      footerTop: footerRect.top,
      listTop: listRect === null ? 0 : listRect.top,
      listBottom: listRect === null ? 0 : listRect.bottom,
      rowHeight:
        list === null || list.firstElementChild === null
          ? 0
          : list.firstElementChild.getBoundingClientRect().height,
      promptScrollTop: prompt.scrollTop,
      promptStart: prompt.textContent.slice(0, ${String(PROMPT_LEAD.length)}),
      promptHeight: prompt.getBoundingClientRect().height,
      panelHeight: panelRect.height,
      panelOverflow: panel.scrollHeight - panel.clientHeight,
      listOverflow: list === null ? 0 : list.scrollHeight - list.clientHeight,
      listHeight: list === null ? 0 : list.clientHeight,
      listRows: list === null ? 0 : list.children.length,
      hasFade: panel.querySelector('[data-version-fade]') !== null,
      hasShowMore: showMore,
    }
  })()`
}

function assertLayout(label, view) {
  if (view === null) {
    throw new Error(`the ${label} details panel is missing`)
  }

  if (Math.abs(view.footerGap) > 1) {
    throw new Error(`the ${label} footer sits ${String(view.footerGap)}px off the panel bottom`)
  }

  if (view.promptScrollTop !== 0) {
    throw new Error(`the ${label} prompt is scrolled to ${String(view.promptScrollTop)}`)
  }

  if (view.promptStart !== PROMPT_LEAD) {
    throw new Error(`the ${label} prompt starts with "${view.promptStart}"`)
  }

  const isOverflowing = view.listOverflow > 1

  if (view.hasFade !== isOverflowing) {
    throw new Error(
      `the ${label} fade is ${String(view.hasFade)} with ${String(view.listOverflow)}px overflow`,
    )
  }

  if (view.panelOverflow > 1) {
    throw new Error(`the ${label} panel clips ${String(view.panelOverflow)}px`)
  }
}

async function detailsLayoutCase(context) {
  const { driver, server, width } = context
  const record = await seedVideo(server, LONG_PROMPT, {
    presetId: 'seedance-2.5',
    aspectRatio: '21:9',
    resolution: '480p',
  })

  try {
    await seedVersions(server, record)

    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView])
    await gotoTab(driver, 'Video')

    await setView(driver, 'List')
    await driver.waitFor(
      `window.__e2e.exists('[data-demo-record="${record.id}"] [data-edit-strip]')`,
      WAIT_MS,
      'the list row versions',
    )

    const listView = await driver.evaluate(measureExpression(`[data-demo-record="${record.id}"]`))

    assertLayout('list row', listView)

    if (!listView.hasShowMore) {
      throw new Error('the list row prompt has no Show more')
    }

    if (listView.listOverflow <= 1 || !listView.hasFade) {
      throw new Error(
        `the list row versions do not scroll and fade: ${String(listView.listOverflow)}px`,
      )
    }

    await driver.captureScreenshot(`details-layout-list-${String(width)}`)

    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${record.id} [role="button"]')`,
      WAIT_MS,
      'the video tile',
    )
    await driver.click(`#history-item-${record.id} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-strip]')`,
      WAIT_MS,
      'the viewer versions',
    )

    const viewerView = await driver.evaluate(measureExpression('[role="dialog"]'))

    assertLayout('viewer', viewerView)

    await driver.captureScreenshot(`details-layout-viewer-${String(width)}`)

    console.log(
      `# details layout ${String(width)}: list footer ${String(listView.footerGap)}px panel ${String(listView.panelHeight)}px list ${String(listView.listTop)}-${String(listView.listBottom)} h${String(listView.listHeight)} ov${String(listView.listOverflow)} row${String(listView.rowHeight)} footerTop${String(listView.footerTop)}; viewer footer ${String(viewerView.footerGap)}px panel ${String(viewerView.panelHeight)}px list h${String(viewerView.listHeight)} ov${String(viewerView.listOverflow)} row${String(viewerView.rowHeight)}`,
    )
  } finally {
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/history/details/**', 'src/features/history/list/**']

export const detailsLayoutCases = [
  {
    name: 'history/details-layout',
    run: detailsLayoutCase,
  },
]
