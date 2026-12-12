import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'

import { confirmDialog, gotoTab, openApp, resetLocal } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const IMAGE = await fs.readFile(new URL('../../fixtures/matting/subject-320.png', import.meta.url))
const REF = await fs.readFile(new URL('../../fixtures/mask-guide/source.png', import.meta.url))

const DRAFT_STATE = `(() => {
  const raw = window.localStorage.getItem(${JSON.stringify(STORAGE_KEYS.imageDraft)})
  return raw === null ? null : JSON.parse(raw).state
})()`

async function upload(server, bytes, name) {
  const form = new FormData()

  form.append('file', new Blob([bytes], { type: 'image/png' }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name} failed: ${String(response.status)}`)
  }

  const [item] = await response.json()

  return item.id
}

function draftOf(server, uploads) {
  const now = new Date(0).toISOString()

  return {
    state: {
      presetId: 'seedream-5-0-flash',
      prompt: 'Area 1 (head): keep the jacket. Area 2: keep the shoes.',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      complexity: null,
      references: [],
      maskPrimaryImageId: uploads.primary,
      maskDoc: {
        schemaVersion: 2,
        primaryImageId: uploads.primary,
        primaryVersionId: null,
        areas: [
          {
            id: 'area-1',
            shape: 'brush',
            rect: null,
            maskFile: null,
            refId: uploads.ref,
            refVersionId: null,
            createdAt: now,
          },
          {
            id: 'area-2',
            shape: 'rect',
            rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
            maskFile: null,
            refId: null,
            refVersionId: null,
            createdAt: now,
          },
        ],
      },
      seed: null,
      modelTitle: 'Seedream 5 Flash',
      modelBadge: null,
      modelIcon: 'sparkles',
    },
    version: 1,
  }
}

async function clearMaskCase(context) {
  const { driver, server } = context
  const primary = await upload(server, IMAGE, `mask-clear-${randomUUID()}.png`)
  const ref = await upload(server, REF, `mask-clear-ref-${randomUUID()}.png`)
  const draft = draftOf(server, { primary, ref })

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await driver.evaluate(
      `window.localStorage.setItem(${JSON.stringify(STORAGE_KEYS.imageDraft)}, ${JSON.stringify(JSON.stringify(draft))})`,
    )
    await driver.reload()
    await driver.waitFor(
      `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
      WAIT_MS,
      'the app after the seeded draft',
    )

    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      15_000,
      'the mask reference card',
    )

    const before = await driver.evaluate(DRAFT_STATE)

    if (before?.maskDoc?.areas?.length !== 2 || before?.prompt === '') {
      throw new Error(`The seeded mask draft is ${JSON.stringify(before)}`)
    }

    await driver.click('[data-image-prompt-bar] [data-clear-draft]')
    await confirmDialog(driver, 'Clear prompt and inputs?', 'Clear')
    await driver.waitFor(
      `(() => {
        const state = ${DRAFT_STATE}
        return state !== null && state.prompt === '' && state.maskDoc === null && state.maskPrimaryImageId === null
      })()`,
      WAIT_MS,
      'the cleared draft',
    )

    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-reference-card]')`,
      10_000,
      'the mask card to clear',
    )

    const isInactive = await driver.evaluate(`(() => {
      const button = document.querySelector('[data-mask-toggle]')
      return button === null ? null : button.getAttribute('data-mask-active')
    })()`)

    if (isInactive !== null) {
      throw new Error(`The mask toggle still reads active as ${JSON.stringify(isInactive)}`)
    }

    const cleared = await driver.evaluate(DRAFT_STATE)

    if (cleared?.references?.length !== 0) {
      throw new Error(`The cleared references are ${JSON.stringify(cleared?.references)}`)
    }

    const undone = await driver.evaluate(`(() => {
      const button = [...document.querySelectorAll('button')].find((node) => {
        return node.innerText.trim() === 'Undo'
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!undone) {
      throw new Error('The Undo action is missing from the toast')
    }

    await driver.waitFor(
      `(() => {
        const state = ${DRAFT_STATE}
        const areas = state?.maskDoc?.areas
        return state?.prompt === ${JSON.stringify(draft.state.prompt)} &&
          Array.isArray(areas) &&
          areas.length === 2 &&
          areas[0].id === 'area-1' &&
          areas[1].id === 'area-2'
      })()`,
      WAIT_MS,
      'the restored mask draft',
    )

    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      10_000,
      'the restored mask reference card',
    )
  } finally {
    await server.api(`/api/uploads/${primary}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/uploads/${ref}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const cases = [
  {
    name: 'mask/clear-restores-mask',
    run: clearMaskCase,
  },
]
