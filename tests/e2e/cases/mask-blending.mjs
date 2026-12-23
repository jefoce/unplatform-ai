import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import {
  captureDpr2,
  clickGenerate,
  fillMaskAreaText,
  gotoTab,
  openApp,
  setView,
} from '../lib/dom.mjs'
import { applyMaskEditor, paintMaskStroke } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'

import { deleteRecord, openGuideMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const DETAIL = '[role="dialog"] [data-details-panel] [data-mask-composite-detail]'
const TEXTURED_FIXTURE = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'engines',
  'gray.jpg',
)

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function seedImageWithVersion(server, prompt) {
  const record = await seedImage(server, prompt)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const versionId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const stack = {
    recordId: record.id,
    coverId: versionId,
    versions: [
      {
        id: versionId,
        parentId: null,
        toolId: 'original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: versionId }),
  })

  return record
}

async function readStack(server, recordId) {
  return server.api(`/api/edits/${recordId}`)
}

async function waitForNewMaskVersion(server, recordId, known) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const stack = await readStack(server, recordId)
    const version = (stack?.versions ?? []).find((entry) => {
      return entry.label === 'Mask edit' && entry.hidden !== true && !known.has(entry.id)
    })

    if (version !== undefined) {
      return version
    }

    await sleep(100)
  }

  throw new Error('No Mask edit version appeared on the source record')
}

async function waitRunSettled(server, generationId) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const run = await server.api(`/api/images/${generationId}`)
    const isActive = ['submitting', 'waiting', 'running', 'saving'].includes(run.status)

    if (!isActive) {
      return run
    }

    await sleep(100)
  }

  throw new Error('The mask run did not finish')
}

async function openDetails(driver, recordId) {
  if (await driver.evaluate(`window.__e2e.exists('[role="dialog"] [data-details-panel]')`)) {
    await driver.click('[role="dialog"] [aria-label="Close"]')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"] [data-details-panel]')`,
      WAIT_MS,
      'the closed details viewer',
    )
  }

  const card = `[data-demo-record="${recordId}"]`
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(card)})`, WAIT_MS, 'the source card')
  await driver.mouseClick(card)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-details-panel]')`,
    WAIT_MS,
    'the details viewer',
  )
}

async function openVersionRow(driver, versionId) {
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('[role="dialog"] [data-edit-version="${versionId}"] [data-version-open]')
      if (button === null) return false
      button.click()
      return true
    })()`,
    WAIT_MS,
    `the version row ${versionId}`,
  )
}

async function readDetailLine(driver) {
  await driver.waitFor(
    `(() => {
      const node = document.querySelector(${JSON.stringify(DETAIL)})
      return node !== null && (node.textContent ?? '').includes('Blend:')
    })()`,
    WAIT_MS,
    'the mask composite detail line',
  )

  return driver.evaluate(`document.querySelector(${JSON.stringify(DETAIL)})?.textContent ?? ''`)
}

function blendingTooltip(expected) {
  const hint = expected === 'Natural' ? 'smooth edges' : 'plain feather'
  return `Blending: ${expected} (${hint})`
}

async function waitBlendingTrigger(driver, expected) {
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-blending] button[aria-label="Blending: ${expected}"]')`,
    WAIT_MS,
    `the Blending trigger reading ${expected}`,
  )

  const reading = await driver.evaluate(`(() => {
    const wrapper = document.querySelector('[data-mask-blending]')
    const button = wrapper?.querySelector('button') ?? null
    const model = document.querySelector('[data-image-prompt-bar] [data-model-chip]')
    if (wrapper === null || button === null) return null
    return {
      text: button.innerText.trim(),
      icon: button.querySelector('svg.lucide-blend') !== null,
      height: button.getBoundingClientRect().height,
      width: button.getBoundingClientRect().width,
      modelHeight: model === null ? null : model.getBoundingClientRect().height,
      wrapperClass: wrapper.getAttribute('class') ?? '',
    }
  })()`)

  if (reading === null) {
    throw new Error(`Missing the Blending trigger for ${expected}`)
  }

  if (reading.text !== expected) {
    throw new Error(`The Blending chip reads ${JSON.stringify(reading.text)}, expected ${expected}`)
  }

  if (!reading.icon) {
    throw new Error('The Blending chip has no Blend icon')
  }

  if (reading.wrapperClass.includes('w-36')) {
    throw new Error(`The Blending chip keeps a fixed wrapper width: ${reading.wrapperClass}`)
  }

  if (reading.width >= 120) {
    throw new Error(`The Blending chip width ${String(reading.width)}px is not content sized`)
  }

  if (reading.modelHeight !== null && Math.abs(reading.height - reading.modelHeight) > 1) {
    throw new Error(
      `The Blending chip is ${String(reading.height)}px tall, the model chip is ${String(reading.modelHeight)}px`,
    )
  }

  const tooltip = blendingTooltip(expected)

  await driver.hover('[data-mask-blending] button')
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => node.textContent.trim() === ${JSON.stringify(tooltip)})`,
    WAIT_MS,
    `the Blending tooltip ${tooltip}`,
  )
  await driver.pressKey('Escape')
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    WAIT_MS,
    'the Blending tooltip to close',
  )
}

async function openBlendingOptions(driver) {
  await driver.click('[data-mask-blending] button')
  await driver.waitFor(
    `window.__e2e.all('[role="radiogroup"] [role="radio"]').length === 2`,
    WAIT_MS,
    'the Blending options',
  )

  return driver.evaluate(
    `window.__e2e.all('[role="radiogroup"] [role="radio"]').map((node) => node.innerText.trim())`,
  )
}

async function selectBlending(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all('[role="radiogroup"] [role="radio"]').find((entry) => {
      return entry.innerText.trim() === ${JSON.stringify(label)}
    })
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No Blending option ${label}`)
  }

  await waitBlendingTrigger(driver, label)
}

async function runMaskEdit(context, prompt, setupBlending) {
  const { driver, server } = context
  const known = new Set()
  const before = await readStack(server, context.recordId)

  for (const version of before.versions ?? []) {
    known.add(version.id)
  }

  await openGuideMaskOnGeneration(context, prompt)
  await paintMaskStroke(driver)
  await applyMaskEditor(driver)
  await waitBlendingTrigger(driver, 'Natural')
  await setupBlending()

  await fillMaskAreaText(driver, 'match the scene')
  await clickGenerate(driver)

  const version = await waitForNewMaskVersion(server, context.recordId, known)
  const run = await waitRunSettled(server, version.generationId)
  const stack = await readStack(server, context.recordId)
  const original = (stack.versions ?? []).find((entry) => {
    return entry.parentId === null
  })

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await openDetails(driver, context.recordId)
  await openVersionRow(driver, version.id)
  const line = await readDetailLine(driver)

  return { version, run, original, line }
}

function assertIncludes(text, parts, label) {
  for (const part of parts) {
    if (!text.includes(part)) {
      throw new Error(`${label} is missing ${JSON.stringify(part)}: ${text}`)
    }
  }
}

async function maskBlendingCase(context) {
  const { driver, server, width } = context
  const record = await seedImageWithVersion(server, `e2e mask blending ${String(width)}`)
  context.recordId = record.id

  try {
    const natural = await runMaskEdit(
      context,
      `e2e mask blending natural ${String(width)}`,
      async () => {
        const labels = await openBlendingOptions(driver)

        if (labels.join(',') !== 'Natural,Simple') {
          throw new Error(`The Blending options read ${JSON.stringify(labels)}`)
        }

        await captureDpr2({
          driver,
          width,
          height: context.height,
          name: `e2e-mask-blending-option-${String(width)}`,
        })

        await driver.pressKey('Escape')
        await driver.waitFor(
          `!window.__e2e.exists('[role="radiogroup"]')`,
          WAIT_MS,
          'the Blending popover to close',
        )
      },
    )

    if (natural.run.input?.maskMode?.blending !== 'natural') {
      throw new Error(
        `The natural request blending is ${String(natural.run.input?.maskMode?.blending)}`,
      )
    }

    if (natural.run.maskComposite?.blending !== 'natural') {
      throw new Error(
        `The natural report blending is ${String(natural.run.maskComposite?.blending)}`,
      )
    }

    const naturalParts = natural.line.split(' · ')

    if (naturalParts.length !== 8) {
      throw new Error(
        `The natural detail line has ${String(naturalParts.length)} tokens: ${natural.line}`,
      )
    }

    assertIncludes(
      natural.line,
      [
        'Edge: feather',
        'Blend: border mix',
        'Align: 0.00px, 0.00px, scale 1.000',
        'Color: matched',
        'Seam: structure',
        'Dof: band ',
        'Tone: matched',
      ],
      'the natural detail line',
    )

    const lightToken = naturalParts[7]

    if (lightToken !== 'Light: spread' && lightToken !== 'Light: unchanged') {
      throw new Error(
        `The natural detail line has light token ${JSON.stringify(lightToken)}: ${natural.line}`,
      )
    }

    await captureDpr2({
      driver,
      width,
      height: context.height,
      name: `e2e-mask-details-${String(width)}`,
    })

    if (natural.original === undefined) {
      throw new Error('The source stack has no original version')
    }

    const simple = await runMaskEdit(
      context,
      `e2e mask blending simple ${String(width)}`,
      async () => {
        await openBlendingOptions(driver)
        await selectBlending(driver, 'Simple')
      },
    )

    if (simple.run.input?.maskMode?.blending !== 'simple') {
      throw new Error(
        `The simple request blending is ${String(simple.run.input?.maskMode?.blending)}`,
      )
    }

    if (simple.run.maskComposite?.blending !== 'simple') {
      throw new Error(`The simple report blending is ${String(simple.run.maskComposite?.blending)}`)
    }

    if (
      simple.line.includes('poisson') ||
      simple.line.includes('matting') ||
      simple.line.includes('border mix')
    ) {
      throw new Error(`The simple detail line still names natural steps: ${simple.line}`)
    }

    assertIncludes(
      simple.line,
      ['Edge: feather', 'Blend: feather', 'Color: ', 'Seam: skipped (simple mode)'],
      'the simple detail line',
    )

    console.log(
      `mask blending ${String(width)}: natural ${JSON.stringify(natural.line)} simple ${JSON.stringify(simple.line)}`,
    )
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/mask/**',
  'src/features/history/details/**',
  'src/features/image-generator/**',
  'src/server/tools/mask/composite.ts',
]

export const maskBlendingCases = [
  {
    name: 'mask/blending-settings',
    run: maskBlendingCase,
    serverEnv: {
      OPENROUTER_MOCK: '1',
      E2E_SUBMIT_GRACE_MS: '0',
      E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE,
    },
  },
]
