import fs from 'node:fs/promises'

import { gotoTab, openApp, pickerTab, setView, waitForLabel, waitPicker } from './dom.mjs'
import { seedImage, seedVideo } from './server.mjs'
import { assertVideoToolSettingsFit } from './video-tool-settings.mjs'

const WAIT_MS = 60_000
const POLL_MS = 50
const IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))
const TERMINAL = new Set(['completed', 'failed', 'cancelled'])

const SCALE_OPTIONS = [
  {
    key: 'Target',
    panelKey: 'Upscale target',
    values: ['2x', '4x'],
    pick: '4x',
    input: ['scale', 4],
    protocol: ['upscale.scale', 'x4'],
  },
]

const TOOLS = [
  {
    kind: 'upscale',
    menu: 'Upscale',
    panel: '[data-upscale-popover]',
    run: '[data-tool-primary]',
    engineLabel: 'Upscale model',
    engines: {
      image: ['SeedVR2 7B Image Upscale', 'SeedVR2 3B Image Upscale'],
      video: ['SeedVR2 Video Upscale'],
    },
    options: { image: SCALE_OPTIONS, video: SCALE_OPTIONS },
  },
  {
    kind: 'remove_background',
    menu: 'Remove background',
    panel: '[data-matting-popover]',
    run: '[data-matting-run]',
    engineLabel: 'Background remover model',
    engines: { image: ['BiRefNet HR Background Removal'], video: [] },
    options: {
      image: [
        {
          key: 'Edge',
          values: ['Soft', 'Hard'],
          pick: 'Hard',
          input: ['edge', 'hard'],
        },
      ],
      video: [
        {
          key: 'Edge',
          values: ['Soft', 'Hard'],
          pick: 'Hard',
          input: ['edge', 'hard'],
        },
      ],
    },
  },
  {
    kind: 'restore',
    menu: 'Restore',
    panel: '[data-restore-panel]',
    run: '[data-tool-primary]',
    engineGroup: '[aria-label="Restore engines"]',
    engines: { image: ['SeedVR2 Detail Restore'], video: [] },
    options: {
      image: [
        {
          key: 'Restore',
          panelKey: 'Restore engines',
          values: ['Faces', 'Denoise', 'Colorize'],
          pick: 'Denoise',
          input: ['kind', 'denoise'],
          customInput: ['kind', 'faces'],
          isEngineRow: true,
        },
      ],
      video: [
        {
          key: 'Restore',
          panelKey: 'Restore engines',
          values: ['Faces', 'Denoise', 'Colorize'],
          pick: 'Denoise',
          input: ['kind', 'denoise'],
          isEngineRow: true,
        },
      ],
    },
  },
  {
    kind: 'smooth_motion',
    menu: 'Smooth motion',
    panel: '[data-smooth-panel]',
    run: '[data-tool-primary]',
    engineGroup: '[aria-label="Tool engine"]',
    engines: { image: [], video: ['FILM Frame Interpolation'] },
    options: {
      image: [],
      video: [
        {
          key: 'Mode',
          values: ['2x', '4x', 'Slow motion'],
          pick: 'Slow motion',
          input: ['mode', 'slow'],
          protocol: ['interpolate.mode', 'slow'],
        },
      ],
    },
  },
  {
    kind: 'depth_map',
    menu: 'Depth map',
    panel: '[data-depth-panel]',
    run: '[data-tool-primary]',
    engines: { image: [], video: [] },
    options: {
      image: [
        {
          key: 'Detail',
          values: ['Standard', 'High'],
          pick: 'High',
          input: ['detail', 'high'],
        },
        { key: 'Invert depth', toggle: true, input: ['invert', true] },
      ],
      video: [
        {
          key: 'Detail',
          values: ['Standard', 'High'],
          pick: 'High',
          input: ['detail', 'high'],
        },
        { key: 'Invert depth', toggle: true, input: ['invert', true] },
      ],
    },
  },
  {
    kind: 'blur_background',
    menu: 'Blur background',
    panel: '[data-blur-panel]',
    run: '[data-tool-primary]',
    engines: { image: [], video: [] },
    options: {
      image: [
        {
          key: 'Blur',
          slider: 'Blur',
          inPopover: true,
          min: 0,
          target: 1,
          input: ['strength', 1],
        },
        {
          key: 'Focus',
          slider: 'Focus',
          inPopover: true,
          min: 0,
          target: 1,
          input: ['focus', 1],
        },
      ],
      video: [],
    },
  },
]

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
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
    throw new Error(`Upload ${name}: ${String(response.status)}`)
  }

  const items = await response.json()
  return items[0]
}

async function installToolCapture(driver) {
  await driver.evaluate(`(() => {
    window.__optionMatrixPosts = []
    window.__optionMatrixPostErrors = []
    if (typeof window.__optionMatrixBaseFetch !== 'function') {
      window.__optionMatrixBaseFetch = window.fetch
    }
    const original = window.__optionMatrixBaseFetch
    window.fetch = async function (...args) {
      const response = await original.apply(this, args)
      const input = args[0]
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      const path = new URL(url, window.location.href).pathname
      const method = (args[1]?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
      if (method === 'POST' && path === '/api/tools') {
        response.clone().text().then((text) => {
          if (response.ok) {
            window.__optionMatrixPosts.push(JSON.parse(text))
            return
          }

          window.__optionMatrixPostErrors.push({ status: response.status, body: text })
        }).catch(() => {})
      }
      return response
    }
    return true
  })()`)
}

async function restoreToolCapture(driver) {
  await driver.evaluate(`(() => {
    if (typeof window.__optionMatrixBaseFetch === 'function') {
      window.fetch = window.__optionMatrixBaseFetch
    }
    delete window.__optionMatrixBaseFetch
    return true
  })()`)
}

async function waitToolDone(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    let record = null

    try {
      record = await server.api(`/api/tools/${id}`)
    } catch (error) {
      if (error instanceof Error && error.message.includes(': 404 ')) {
        return null
      }

      throw error
    }

    if (TERMINAL.has(record.status)) {
      return record
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Tool ${id} did not finish`)
}

async function waitToolPost(driver, server) {
  const deadline = Date.now() + 15_000

  while (Date.now() < deadline) {
    const failure = await driver.evaluate('window.__optionMatrixPostErrors[0] ?? null')

    if (failure !== null) {
      throw new Error(`POST /api/tools failed: ${failure.status} ${failure.body}`)
    }

    const posts = await driver.evaluate('window.__optionMatrixPosts')

    if (posts.length > 0) {
      const body = posts[0]
      await waitToolDone(server, body.id)
      return body
    }

    await sleep(100)
  }

  throw new Error('No /api/tools request reached the server')
}

function assertRequestOption(params) {
  const { body, option, label, isCustomEngine } = params
  const [key, value] =
    isCustomEngine && option.customInput !== undefined ? option.customInput : option.input

  if (body.inputs?.[key] !== value) {
    throw new Error(
      `${label} input ${key}=${JSON.stringify(body.inputs?.[key])}, want ${JSON.stringify(value)}`,
    )
  }

  if (option.protocol && isCustomEngine) {
    const [name, protocolValue] = option.protocol

    if (body.toolOptions?.[name] !== protocolValue) {
      throw new Error(
        `${label} option ${name}=${JSON.stringify(body.toolOptions?.[name])}, want ${JSON.stringify(protocolValue)}`,
      )
    }
  }
}

function assertRequestOptions(params) {
  if (!params.isCustomEngine && params.body.toolOptions !== undefined) {
    throw new Error(
      `${params.label} builtin sent toolOptions ${JSON.stringify(params.body.toolOptions)}, want none`,
    )
  }

  for (const option of params.options) {
    assertRequestOption({
      body: params.body,
      option,
      label: params.label,
      isCustomEngine: params.isCustomEngine,
    })
  }
}

async function setSliderValue(driver, selector, option) {
  const focused = await driver.evaluate(`(() => {
    const thumb = [...window.__e2e.all(${JSON.stringify(selector)})].find((node) => node.getClientRects().length > 0)
    if (thumb === undefined) return false
    thumb.focus()
    return true
  })()`)

  if (!focused) {
    throw new Error(`No ${option.key} slider at ${selector}`)
  }

  await driver.pressKey('Home')

  const steps = Math.round((option.target - option.min) / 1)

  for (let index = 0; index < steps; index += 1) {
    await driver.pressKey('ArrowRight')
  }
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

async function clickText(driver, text) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all('button, [role="radio"], [role="menuitem"], [role="option"]').find((entry) => {
        return entry.getClientRects().length > 0 && (entry.innerText ?? '').trim().startsWith(${JSON.stringify(text)})
      })
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `the ${text} option`,
  )
}

async function pickToolFromBar(driver, kind) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row=${JSON.stringify(kind)}]')`,
    WAIT_MS,
    `the ${kind} picker row`,
  )
  await clickVisible(driver, `[data-tool-picker-row="${kind}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode=${JSON.stringify(kind)}]')`,
    WAIT_MS,
    `the ${kind} bar mode`,
  )
}

async function attachUpload(driver, rootSelector, upload) {
  await clickVisible(driver, `${rootSelector} [data-tool-bar-input]`)
  await waitPicker(driver)
  await pickerTab(driver, 'Uploads')
  await waitForLabel(driver, upload.originalName, WAIT_MS)
  await driver.clickLabel(upload.originalName)
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-bar-input-title]')`,
    WAIT_MS,
    'the upload input',
  )
}

async function freshPopoverItem(context, tab) {
  const { server } = context
  const prompt = `e2e option matrix ${tab} ${String(Date.now())}`

  if (tab === 'image') {
    const record = await seedImage(server, prompt)
    const output = record.outputs.find((entry) => {
      return entry.status === 'saved'
    })

    if (output === undefined) {
      throw new Error('The seeded image has no saved output')
    }

    return output.id
  }

  const record = await seedVideo(server, prompt, { duration: 5, resolution: '480p' })

  return record.id
}

async function selectEngineOnPanel(driver, tool, engine) {
  if (tool.engineLabel !== undefined) {
    await clickVisible(driver, `${tool.panel} [aria-label=${JSON.stringify(tool.engineLabel)}]`)
    await driver.waitFor(
      `window.__e2e.exists('[role="radiogroup"][aria-label=${JSON.stringify(tool.engineLabel)}] [data-model-option]')`,
      WAIT_MS,
      `the ${engine} engine list`,
    )
    const picked = await driver.evaluate(`(() => {
      const rows = [...document.querySelectorAll(${JSON.stringify(`[role="radiogroup"][aria-label=${JSON.stringify(tool.engineLabel)}] [data-model-option]`)})]
      const row = rows.find((node) => (node.innerText ?? '').includes(${JSON.stringify(engine)}) && node.getAttribute('aria-disabled') !== 'true')
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    if (!picked) {
      throw new Error(`No ${engine} engine row`)
    }

    return
  }

  if (tool.engineGroup !== undefined) {
    const selector = `${tool.panel} ${tool.engineGroup} [data-model-option]`
    const picked = await driver.evaluate(`(() => {
      const rows = [...document.querySelectorAll(${JSON.stringify(selector)})]
      const row = rows.find((node) => (node.innerText ?? '').includes(${JSON.stringify(engine)}) && node.getAttribute('aria-disabled') !== 'true')
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    if (!picked) {
      throw new Error(`No ${engine} engine row in ${selector}`)
    }
  }
}

function pickOptionOnPanelScript(params) {
  const { panel, option } = params
  const key = option.panelKey ?? option.key
  const root = `${panel} [role="radiogroup"][aria-label=${JSON.stringify(key)}]`
  return `(() => {
    const rows = [...document.querySelectorAll(${JSON.stringify(`${root} [data-model-option], ${root} [role="radio"]`)})]
    const row = rows.find((node) => (node.innerText ?? '').trim().startsWith(${JSON.stringify(option.pick)}))
    if (row === undefined || row.getAttribute('aria-disabled') === 'true') return false
    row.click()
    return true
  })()`
}

async function pickOptionOnBar(driver, option) {
  if (option.isEngineRow === true) {
    await selectEngineOnBar(driver, option.pick)
    return
  }

  if (option.slider !== undefined) {
    const root = option.inPopover === true ? '[role="dialog"]' : '[data-image-prompt-bar]'
    await setSliderValue(driver, `${root} [aria-label=${JSON.stringify(option.slider)}]`, option)

    return
  }

  if (option.toggle === true) {
    const opened = await driver.evaluate(`(() => {
      const button = window.__e2e.all('[data-image-prompt-bar] [aria-label]').find((entry) => {
        return (entry.getAttribute('aria-label') ?? '').startsWith('Depth:')
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!opened) {
      throw new Error('No Depth chip in the image bar')
    }

    await clickText(driver, 'Near dark')
    return
  }

  const opened = await driver.evaluate(`(() => {
    const buttons = window.__e2e.all('[data-image-prompt-bar] [aria-label]')
    const button = buttons.find((entry) => {
      return (entry.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(`${option.key}:`)})
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!opened) {
    throw new Error(`No ${option.key} chip in the image bar`)
  }

  await clickText(driver, option.pick)
}

async function pickOptionOnVideoPanel(driver, tool, option) {
  if (option.isEngineRow === true) {
    await selectEngineOnVideoPanel(driver, option.pick)
    return
  }

  if (option.slider !== undefined) {
    await setSliderValue(
      driver,
      `[data-video-tool-settings] [aria-label=${JSON.stringify(option.slider)}]`,
      option,
    )
    return
  }

  if (option.toggle === true) {
    const opened = await driver.evaluate(`(() => {
      const root = document.querySelector('[data-video-tool-settings]')
      if (root === null) return false
      const button = [...root.querySelectorAll('button[aria-label]')].find((entry) => {
        return (entry.getAttribute('aria-label') ?? '').startsWith('Depth:')
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!opened) {
      throw new Error(`No Depth setting in ${tool.kind} video panel`)
    }

    await clickText(driver, 'Near dark')
    return
  }

  const prefix = option.videoKey ?? option.key
  const opened = await driver.evaluate(`(() => {
    const buttons = window.__e2e.all('[data-video-tool-settings] button[aria-label]')
    const button = buttons.find((entry) => {
      return (entry.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(`${prefix}:`)})
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!opened) {
    throw new Error(`No ${option.key} setting in ${tool.kind} video panel`)
  }

  await clickText(driver, option.pick)
}

async function selectEngineOnBar(driver, engine) {
  await clickVisible(driver, '[data-image-prompt-bar] [aria-label="Tool model"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-model-option]')`,
    WAIT_MS,
    `the ${engine} bar engine list`,
  )
  const picked = await driver.evaluate(`(() => {
    const row = [...document.querySelectorAll('[data-model-option]')].find((node) => {
      return (node.innerText ?? '').includes(${JSON.stringify(engine)}) && node.getAttribute('aria-disabled') !== 'true'
    })
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  if (!picked) {
    throw new Error(`No ${engine} bar engine row`)
  }
}

async function selectEngineOnVideoPanel(driver, engine) {
  await clickVisible(driver, '[data-video-tool-settings] [aria-label="Tool model"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-model-option]')`,
    WAIT_MS,
    `the ${engine} video panel engine list`,
  )
  const picked = await driver.evaluate(`(() => {
    const row = [...document.querySelectorAll('[data-model-option]')].find((node) => {
      return (node.innerText ?? '').includes(${JSON.stringify(engine)}) && node.getAttribute('aria-disabled') !== 'true'
    })
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  if (!picked) {
    throw new Error(`No ${engine} video panel engine row`)
  }
}

async function testSurface(params) {
  const { context, tab, surface, tool, engine, options } = params
  const { driver, server, width } = context
  const label = `${tool.kind}/${engine}/${tab}/${surface}`
  const isModeSurface = surface === 'bar' || surface === 'panel'
  let popoverItemId = null

  if (!isModeSurface) {
    popoverItemId = await freshPopoverItem(context, tab)
  }

  await openApp(context)
  await installToolCapture(driver)

  if (isModeSurface) {
    if (tab === 'image') {
      await gotoTab(driver, 'Image')
      await pickToolFromBar(driver, tool.kind)
      await attachUpload(driver, '[data-image-prompt-bar]', context.imageUpload)
    } else {
      await gotoTab(driver, 'Video')
      const opened = await driver.evaluate(`(() => {
        const chip = [...document.querySelectorAll('[data-demo-model-trigger="video"]')].find((node) => node.getClientRects().length > 0)
        if (chip === undefined) return false
        chip.click()
        return true
      })()`)

      if (!opened) {
        throw new Error('No video generation model chip')
      }

      await driver.waitFor(
        `window.__e2e.exists('[data-tool-picker-row=${JSON.stringify(tool.kind)}]')`,
        WAIT_MS,
        'the video tool row',
      )
      await clickVisible(driver, `[data-tool-picker-row="${tool.kind}"]`)
      await driver.waitFor(
        `window.__e2e.exists('[data-video-tool-mode]')`,
        WAIT_MS,
        'the video tool mode',
      )
      await attachUpload(driver, '[data-video-tool-mode]', context.videoUpload)
    }

    if (engine !== 'builtin' && tab === 'image') {
      await selectEngineOnBar(driver, engine)
    }

    if (engine !== 'builtin' && tab === 'video') {
      await selectEngineOnVideoPanel(driver, engine)
    }

    if (tab === 'image' && tool.kind === 'blur_background') {
      await clickVisible(driver, '[data-image-prompt-bar] [aria-label^="Blur "]')
      await driver.waitFor(
        `window.__e2e.exists('[role="dialog"] [aria-label="Blur"]')`,
        WAIT_MS,
        'the Blur options',
      )
    }

    for (const item of options) {
      if (tab === 'image') {
        await pickOptionOnBar(driver, item)
      } else {
        await pickOptionOnVideoPanel(driver, tool, item)
      }
    }

    if (tab === 'image' && tool.kind === 'restore' && engine !== 'builtin') {
      await selectEngineOnBar(driver, engine)
    }

    if (tab === 'image') {
      await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-primary]')
    } else {
      await assertVideoToolSettingsFit(driver, label)
      await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-primary]')
    }

    const body = await waitToolPost(driver, server)
    assertRequestOptions({ body, options, label, isCustomEngine: engine !== 'builtin' })
    console.log(
      `# screenshot ${await driver.captureScreenshot(`tool-option-matrix-${tab}-${surface}-${tool.kind}-${width}`)}`,
    )
    return
  }

  if (tab === 'image') {
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openViewerTool(driver, popoverItemId, tool.menu, tool.panel)
  } else {
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await openViewerTool(driver, popoverItemId, tool.menu, tool.panel)
  }

  if (engine !== 'builtin') {
    await selectEngineOnPanel(driver, tool, engine)
  }

  for (const item of options) {
    if (item.isEngineRow === true) {
      const picked = await driver.evaluate(
        pickOptionOnPanelScript({ panel: tool.panel, option: item }),
      )

      if (!picked) {
        throw new Error(`${label}: no ${item.key} row ${item.pick}`)
      }

      continue
    }

    if (item.slider !== undefined) {
      await setSliderValue(driver, `${tool.panel} [aria-label="${item.slider}"]`, item)
      continue
    }

    if (item.toggle === true) {
      await clickVisible(driver, `${tool.panel} [aria-label="Invert depth"]`)
      continue
    }

    const picked = await driver.evaluate(
      pickOptionOnPanelScript({ panel: tool.panel, option: item }),
    )

    if (!picked) {
      throw new Error(`${label}: no ${item.key} option ${item.pick}`)
    }
  }

  if (tool.kind === 'restore' && engine !== 'builtin') {
    await selectEngineOnPanel(driver, tool, engine)
  }

  await clickVisible(driver, `${tool.panel} ${tool.run}`)
  const body = await waitToolPost(driver, server)
  assertRequestOptions({ body, options, label, isCustomEngine: engine !== 'builtin' })
  console.log(
    `# screenshot ${await driver.captureScreenshot(`tool-option-matrix-${tab}-popover-${tool.kind}-${width}`)}`,
  )
}

async function openViewerTool(driver, itemId, menuLabel, panelSelector) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`#history-item-${itemId}`)})`,
    WAIT_MS,
    'the history card',
  )
  await driver.click(`#history-item-${itemId} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(menuLabel)}
    })
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${menuLabel} menu item is not usable`)
  }

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(panelSelector)})`,
    WAIT_MS,
    `the ${menuLabel} panel`,
  )
}

export async function runToolOptionMatrixCase(context, targetKind) {
  const { driver, server, width } = context
  const imageUpload = await uploadFile({
    server,
    name: 'tool-options.png',
    type: 'image/png',
    bytes: IMAGE,
  })
  const videoUpload = await uploadFile({
    server,
    name: 'tool-options.mp4',
    type: 'video/mp4',
    bytes: VIDEO,
  })

  context.imageUpload = imageUpload
  context.videoUpload = videoUpload
  const tools = TOOLS.filter((entry) => {
    return entry.kind === targetKind
  })

  if (tools.length === 0) {
    throw new Error(`Unknown tool option matrix kind: ${targetKind}`)
  }

  try {
    for (const tool of tools) {
      for (const tab of ['image', 'video']) {
        const options = tool.options[tab]

        if (options.length === 0) {
          continue
        }

        const surfaces = tab === 'image' ? ['bar', 'popover'] : ['panel', 'popover']
        const engines = ['builtin', ...(tool.engines[tab] ?? [])]

        for (const engine of engines) {
          for (const surface of surfaces) {
            await testSurface({
              context,
              tab,
              surface,
              tool,
              engine,
              options,
            })
          }
        }
      }
    }
  } finally {
    await restoreToolCapture(driver)
  }

  console.log(`tool option matrix ${targetKind} done at ${String(width)}`)
}
