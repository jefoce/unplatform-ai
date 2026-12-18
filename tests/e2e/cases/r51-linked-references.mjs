import {
  clickWhenReady,
  confirmDialog,
  gotoTab,
  openApp,
  resetLocal,
  setPrompt,
  setView,
  waitForToastsToClear,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const COMPLETE_MS = 60_000

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  const shot = await driver.captureScreenshot(`${name}-${String(context.width)}`)

  console.log(`# proof ${shot}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function waitImageRefs(driver, count) {
  await driver.waitFor(
    `window.__e2e.all('[data-image-references] [data-reference-id]').length === ${String(count)}`,
    WAIT_MS,
    `${String(count)} image references`,
  )
}

async function waitCompletedImage(server, prompt) {
  const deadline = Date.now() + COMPLETE_MS

  while (Date.now() < deadline) {
    const result = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)

    if (result.items.some((item) => item.status === 'completed')) {
      return
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 250)
    })
  }

  throw new Error('The mock image generation did not complete')
}

async function deleteHistoryImage(driver, outputId) {
  await driver.mouseClick(`#history-item-${outputId} [aria-label="More actions"]`)
  await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, 10_000, 'the more menu')

  const clicked = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menu"] [role="menuitem"]').find((node) => {
      return node.innerText.trim() === 'Delete'
    })
    if (item === undefined) return false
    item.click()
    return true
  })()`)

  assert(clicked, 'The more menu has no Delete item')
  await confirmDialog(driver, 'Delete image?', 'Delete')
}

async function linkedReferenceCase(context) {
  const { driver, server } = context
  const prompt = `e2e linked reference ${String(Date.now())}`
  const record = await seedImage(server, prompt)
  const output = record.outputs[0]

  assert(output !== undefined, 'The seeded image has no output')

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${output.id}')`,
    WAIT_MS,
    'the seeded image card',
  )

  await clickWhenReady(driver, `#history-item-${output.id} [aria-label="Reference"]`)
  await waitImageRefs(driver, 1)

  await deleteHistoryImage(driver, output.id)

  await driver.waitFor(
    `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => {
      return node.innerText.includes('Pinned')
    })`,
    WAIT_MS,
    'the pinned reference toast',
  )
  await driver.waitFor(
    `!window.__e2e.exists('#history-item-${output.id}')`,
    WAIT_MS,
    'the deleted image card',
  )

  const references = await driver.evaluate(`(() => {
    const nodes = window.__e2e.all('[data-image-references] [data-reference-id]')
    return {
      ids: nodes.map((node) => {
        return node.getAttribute('data-reference-id')
      }),
      missing: nodes.some((node) => {
        return node.innerText.includes('File missing')
      }),
    }
  })()`)

  assert(references.ids.length === 1, 'The draft reference did not survive the delete')
  assert(!references.missing, 'The surviving draft reference shows File missing')

  const uploads = await server.api(`/api/uploads?ids=${encodeURIComponent(references.ids[0])}`)

  assert(uploads.length === 1, 'The pinned upload record is missing')
  assert(uploads[0].missing === false, 'The pinned upload is marked missing')
  assert(uploads[0].source === 'file', 'The pinned upload is not a standalone file')

  await captureDpr2(context, driver, 'r51-linked-references-pinned')

  await setPrompt(driver, prompt)
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
    WAIT_MS,
    'the enabled Generate button',
  )
  await driver.click('[data-image-prompt-bar] [data-landmark="generate-action"] button')
  await waitCompletedImage(server, prompt)
  await waitImageRefs(driver, 1)
  await captureDpr2(context, driver, 'r51-linked-references-complete')
  console.log(`# r51-linked-references ${String(context.width)} pinned and generated`)
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/history/**',
  'src/features/image-generator/**',
  'src/lib/api/uploads.ts',
  'src/server/jobs/record-delete-guard.ts',
  'src/server/services/upload-pin.ts',
  'src/server/services/upload-target.ts',
  'src/server/fs/upload-link-file.ts',
  'src/app/api/uploads/**',
]

export const r51LinkedReferenceCases = [
  {
    name: 'references/r51-linked-delete',
    run: linkedReferenceCase,
    needsSeed: false,
    fresh: true,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
