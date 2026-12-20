import fs from 'node:fs/promises'

import { gotoTab, openApp, pickerTab, waitForLabel, waitPicker } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'
import { assertVideoToolSettingsFit } from '../lib/video-tool-settings.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250
const IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function uploadFile(params) {
  const { server, name, type, bytes } = params
  const form = new FormData()

  form.append('file', new Blob([bytes], { type }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name}: ${String(response.status)} ${await response.text()}`)
  }

  const items = await response.json()

  return items[0]
}

async function clickVisible(driver, selector) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `a visible ${selector}`,
  )
}

async function openToolPicker(driver, panel) {
  await clickVisible(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="upscale"]')`,
    WAIT_MS,
    'the Tools group',
  )
}

async function pickTool(driver, tool) {
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

async function chooseOption(driver, title) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all('button').find((entry) => {
      return entry.getClientRects().length > 0 && entry.innerText.trim().startsWith(${JSON.stringify(title)})
    })
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No option ${title}`)
  }
}

async function countOf(server, route) {
  const page = await server.api(route)
  return Array.isArray(page.items) ? page.items.length : 0
}

async function versionCount(server, recordId) {
  const stack = await server.api(`/api/edits/${recordId}`).catch(() => {
    return null
  })
  return Array.isArray(stack?.versions) ? stack.versions.length : 0
}

async function waitForAppendedVersion(server, recordId, before) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const count = await versionCount(server, recordId)

    if (count > before) {
      return
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No new version on ${recordId}`)
}

async function imageToolCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e tool prompt ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  await uploadFile({ server, name: 'tool-image.png', type: 'image/png', bytes: IMAGE })

  const before = await countOf(server, '/api/images?limit=100')
  const beforeVersions = await versionCount(server, record.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await openToolPicker(driver, '[data-image-prompt-bar]')
    await pickTool(driver, 'upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
      WAIT_MS,
      'the image tool mode',
    )

    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${record.preset.title} generation`)
    await driver.waitFor(
      `(() => {
        const title = document.querySelector('[data-tool-bar-input-title]')
        return title !== null && title.innerText.includes(${JSON.stringify(record.preset.title)})
      })()`,
      WAIT_MS,
      'the record input name',
    )

    await driver.clickLabel('Target: 2x')
    await chooseOption(driver, '4x')
    await driver.waitFor(
      `window.__e2e.text('[data-tool-bar-primary]').trim() === 'GENERATE'`,
      WAIT_MS,
      'the upscale verb',
    )
    await clickVisible(driver, '[data-tool-bar-primary]')

    await waitForAppendedVersion(server, record.id, beforeVersions)

    const after = await countOf(server, '/api/images?limit=100')

    if (after !== before) {
      throw new Error('The record input created a new item')
    }

    console.log(`# screenshot ${await driver.captureScreenshot('tool-mode-image')}`)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function videoToolCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e tool video ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  await uploadFile({ server, name: 'tool-video.mp4', type: 'video/mp4', bytes: VIDEO })

  const before = await countOf(server, '/api/generations?limit=100')
  const beforeVersions = await versionCount(server, record.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await openToolPicker(driver, '[data-generator-panel]')
    await pickTool(driver, 'smooth_motion')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode]')`,
      WAIT_MS,
      'the video tool mode',
    )

    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Video generations')
    await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${record.preset.title} generation`)
    await driver.waitFor(
      `(() => {
        const title = document.querySelector('[data-tool-bar-input-title]')
        return title !== null && title.innerText.includes(${JSON.stringify(record.preset.title)})
      })()`,
      WAIT_MS,
      'the record input name',
    )

    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-primary]')

    await waitForAppendedVersion(server, record.id, beforeVersions)

    const after = await countOf(server, '/api/generations?limit=100')

    if (after !== before) {
      throw new Error('The record input created a new item')
    }

    console.log(`# screenshot ${await driver.captureScreenshot('tool-mode-video')}`)
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function waitToolDone(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(`The tool run ${id} ended ${record.status}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The tool run ${id} timed out`)
}

async function waitToolRecord(server, recordId, role) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const tools = await server.api('/api/tools')
    const match = tools
      .filter((entry) => {
        return entry.role === role && entry.source?.recordId === recordId
      })
      .at(-1)

    if (match !== undefined) {
      return match
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No ${role} record for ${recordId}`)
}

function pickerRect(driver) {
  return driver.evaluate(`window.__e2e.rect('[data-landmark="picker-content"]')`)
}

async function videoSettingsCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e video settings ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  await uploadFile({ server, name: 'tool-video.mp4', type: 'video/mp4', bytes: VIDEO })

  let tool = null

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await openToolPicker(driver, '[data-generator-panel]')
    await pickTool(driver, 'upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-settings] [aria-label="Target: 2x"]')`,
      WAIT_MS,
      'the upscale target setting',
    )

    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Video generations')
    await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${record.preset.title} generation`)
    await driver.waitFor(
      `(() => {
        const title = document.querySelector('[data-tool-bar-input-title]')
        return title !== null && title.innerText.includes(${JSON.stringify(record.preset.title)})
      })()`,
      WAIT_MS,
      'the record input name',
    )

    await driver.clickLabel('Target: 2x')
    await chooseOption(driver, '4x')
    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-primary]')

    tool = await waitToolRecord(server, record.id, 'upscale_video')

    if (tool.inputs?.scale !== 4) {
      throw new Error(`The upscale record scale is ${JSON.stringify(tool.inputs)}`)
    }

    console.log(`video settings target ${String(tool.inputs.scale)} on ${tool.id}`)
  } finally {
    if (tool !== null) {
      await server.api(`/api/tools/${tool.id}/cancel`, { method: 'POST' }).catch(() => null)
    }

    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function videoPickerCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e video picker ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await driver.clickText('References')
    await driver.waitFor(
      `window.__e2e.exists('[data-references-box]')`,
      WAIT_MS,
      'the references box',
    )
    await clickVisible(driver, '[data-references-box] button')
    await waitPicker(driver)

    const referencesRect = await pickerRect(driver)

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-landmark="picker-content"]')`,
      WAIT_MS,
      'the references picker to close',
    )

    await openToolPicker(driver, '[data-generator-panel]')
    await pickTool(driver, 'upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode]')`,
      WAIT_MS,
      'the video tool mode',
    )

    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
    await waitPicker(driver)

    const toolRect = await pickerRect(driver)

    if (
      referencesRect === null ||
      toolRect === null ||
      Math.round(referencesRect.x) !== Math.round(toolRect.x) ||
      Math.round(referencesRect.width) !== Math.round(toolRect.width)
    ) {
      throw new Error(
        `Picker rect mismatch: references ${JSON.stringify(referencesRect)} tool ${JSON.stringify(toolRect)}`,
      )
    }

    await pickerTab(driver, 'Video generations')
    await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${record.preset.title} generation`)
    await driver.waitFor(
      `(() => {
        const title = document.querySelector('[data-tool-bar-input-title]')
        const thumb = document.querySelector('[data-tool-bar-input-thumb]')
        return title !== null && thumb !== null && title.innerText.includes(${JSON.stringify(record.preset.title)})
      })()`,
      WAIT_MS,
      'the picked video thumb and name',
    )

    console.log(
      `video picker references ${String(referencesRect.x)}/${String(referencesRect.width)} tool ${String(toolRect.x)}/${String(toolRect.width)}`,
    )
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function cleanUpChipCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e clean up chip ${String(Date.now())}`)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await openToolPicker(driver, '[data-image-prompt-bar]')
    await pickTool(driver, 'clean_up')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="clean_up"]')`,
      WAIT_MS,
      'the clean up tool mode',
    )
    await driver.waitFor(
      `(() => {
        const node = document.querySelector('[data-image-prompt-bar] [aria-label="Tool model"]')
        return node !== null && node.innerText.trim() !== ''
      })()`,
      WAIT_MS,
      'the clean up model chip',
    )

    const chip = await driver.evaluate(
      `(() => {
        const node = document.querySelector('[data-image-prompt-bar] [aria-label="Tool model"]')
        return node === null ? null : node.innerText.trim()
      })()`,
    )

    if (chip === null) {
      throw new Error('The clean up tool mode has no model chip')
    }

    console.log(`clean up chip ${chip}`)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function pickRecordInput(driver, record, tab) {
  await clickVisible(driver, '[data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, tab)
  await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
  await driver.clickLabel(`Use ${record.preset.title} generation`)
  await driver.waitFor(
    `(() => {
      const title = document.querySelector('[data-tool-bar-input-title]')
      return title !== null && title.innerText.includes(${JSON.stringify(record.preset.title)})
    })()`,
    WAIT_MS,
    'the record input name',
  )
}

function assertDepthInputs(tool) {
  if (tool.inputs?.detail !== 'standard' || tool.inputs?.invert !== false) {
    throw new Error(`The depth record inputs are ${JSON.stringify(tool.inputs)}`)
  }
}

async function depthImageCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e depth image ${String(Date.now())}`)
  const before = await countOf(server, '/api/images?limit=100')
  const beforeVersions = await versionCount(server, record.id)
  let tool = null

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await openToolPicker(driver, '[data-image-prompt-bar]')
    await pickTool(driver, 'depth_map')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="depth_map"]')`,
      WAIT_MS,
      'the image depth mode',
    )

    await pickRecordInput(driver, record, 'Generations')
    await clickVisible(driver, '[data-tool-bar-primary]')

    tool = await waitToolRecord(server, record.id, 'depth_map')
    assertDepthInputs(tool)
    await waitForAppendedVersion(server, record.id, beforeVersions)

    const after = await countOf(server, '/api/images?limit=100')

    if (after !== before) {
      throw new Error('The depth run created a new item')
    }

    console.log(`# screenshot ${await driver.captureScreenshot('tool-mode-depth-image')}`)
  } finally {
    if (tool !== null) {
      await server.api(`/api/tools/${tool.id}/cancel`, { method: 'POST' }).catch(() => null)
    }

    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function depthVideoCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e depth video ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })
  const before = await countOf(server, '/api/generations?limit=100')
  const beforeVersions = await versionCount(server, record.id)
  let tool = null

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await openToolPicker(driver, '[data-generator-panel]')
    await pickTool(driver, 'depth_map')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode]')`,
      WAIT_MS,
      'the video depth mode',
    )

    await pickRecordInput(driver, record, 'Video generations')
    await assertVideoToolSettingsFit(driver, 'tools/tool-mode-depth-video')
    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-primary]')

    tool = await waitToolRecord(server, record.id, 'depth_map_video')
    assertDepthInputs(tool)
    await waitForAppendedVersion(server, record.id, beforeVersions)

    const after = await countOf(server, '/api/generations?limit=100')

    if (after !== before) {
      throw new Error('The depth video run created a new item')
    }

    console.log(`# screenshot ${await driver.captureScreenshot('tool-mode-depth-video')}`)
  } finally {
    if (tool !== null) {
      await server.api(`/api/tools/${tool.id}/cancel`, { method: 'POST' }).catch(() => null)
    }

    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function depthDetailsCase(context) {
  const { driver, server } = context
  const upload = await uploadFile({
    server,
    name: 'depth-details.png',
    type: 'image/png',
    bytes: IMAGE,
  })
  const run = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'depth_map',
      engine: 'builtin',
      source: { uploadId: upload.id },
      fromVersionId: null,
      inputs: { invert: false, detail: 'standard' },
      origin: { kind: 'tool', tool: 'depth_map', options: {} },
      destination: 'new-item',
    }),
  })
  let savedId = null

  try {
    const finished = await waitToolDone(server, run.id)
    const saved = await server.api(`/api/images/${finished.savedAs}`)
    const outputId = saved.outputs[0]?.id

    if (typeof outputId !== 'string') {
      throw new Error('The depth run saved no output')
    }

    savedId = finished.savedAs

    await openApp(context)
    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${outputId}')`,
      WAIT_MS,
      'the saved depth tile',
    )

    const opened = await driver.evaluate(`(() => {
      const row = document.querySelector('#history-item-${outputId}')
      const button = row?.querySelector('[role="button"][aria-label="Open image details"]')
      if (button === undefined || button === null) return false
      button.click()
      return true
    })()`)

    if (!opened) {
      throw new Error('The saved depth tile has no open details control')
    }

    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-details-panel] [data-tool-details]')`,
      WAIT_MS,
      'the depth tool details panel',
    )

    const badges = await driver.evaluate(
      `[...document.querySelectorAll('[role="dialog"] [data-details-panel] [data-tool-setting]')].map((node) => node.textContent.trim())`,
    )

    if (!badges.includes('Standard') || !badges.includes('Near bright')) {
      throw new Error(`The depth details badges are ${badges.join(', ')}`)
    }

    console.log(`# screenshot ${await driver.captureScreenshot('tool-mode-depth-details')}`)
  } finally {
    if (savedId !== null) {
      await server.api(`/api/images/${savedId}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

export const widths = [1440]

export const globs = [
  'src/features/tools/**',
  'src/features/image-generator/**',
  'src/features/generator/**',
  'src/core/tools/**',
  'src/server/tools/**',
]

export const toolModePromptCases = [
  {
    name: 'tools/tool-mode-image',
    run: imageToolCase,
  },
  {
    name: 'tools/tool-mode-video',
    run: videoToolCase,
  },
  {
    name: 'tools/tool-mode-video-settings',
    run: videoSettingsCase,
  },
  {
    name: 'tools/tool-mode-video-picker',
    run: videoPickerCase,
  },
  {
    name: 'tools/tool-mode-clean-up-chip',
    run: cleanUpChipCase,
  },
  {
    name: 'tools/tool-mode-depth-image',
    run: depthImageCase,
  },
  {
    name: 'tools/tool-mode-depth-video',
    run: depthVideoCase,
  },
  {
    name: 'tools/depth-details',
    run: depthDetailsCase,
  },
]
