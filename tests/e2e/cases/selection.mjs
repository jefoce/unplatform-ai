import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import {
  createImageRecord,
  installBuiltinModel,
  seedImage,
  seedVideo,
  waitRecord,
} from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

async function selectRecords(driver, prompts) {
  const clicked = await driver.evaluate(`(() => {
    const prompts = ${JSON.stringify(prompts)}
    let count = 0
    for (const prompt of prompts) {
      const box = window.__e2e.all('[role="checkbox"]').find((node) => (node.getAttribute('aria-label') ?? '').includes(prompt))
      if (box === undefined) continue
      box.click()
      count += 1
    }
    return count
  })()`)

  if (clicked !== prompts.length) {
    throw new Error(`Selected ${String(clicked)} of ${String(prompts.length)} records`)
  }

  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(`${String(prompts.length)} selected`)})`,
    10_000,
    'the selection count',
  )

  return clicked
}

async function clickReadyToolbarButton(driver, label) {
  await driver.waitFor(
    `(() => {
      const button = window.__e2e.all('[role="toolbar"] button').find((node) => {
        return node.innerText.trim() === ${JSON.stringify(label)} && node.getClientRects().length > 0
      })
      if (button === undefined || button.disabled) return false
      button.click()
      return true
    })()`,
    15_000,
    `the ${label} action`,
  )
}

async function recordToasts(driver) {
  await driver.evaluate(`(() => {
    window.__e2eToasts = []
    const record = () => {
      for (const node of document.querySelectorAll('[data-sonner-toast]')) {
        const text = (node.textContent ?? '').trim()
        if (text !== '' && window.__e2eToasts.indexOf(text) === -1) {
          window.__e2eToasts.push(text)
        }
      }
    }
    record()
    window.__e2eToastObserver = new MutationObserver(record)
    window.__e2eToastObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    })
  })()`)
}

async function mixedSelection(context) {
  const { driver, server } = context

  // Both records wait the same submit grace, so create the selectable pair
  // together and give the later pending record its own fresh window.
  // Prompts stay under 40 chars so the checkbox label keeps the full text.
  const suffix = String(Date.now())
  const [savedCreated, failedCreated] = await Promise.all([
    createImageRecord(server, `e2e saved ${suffix}`),
    createImageRecord(server, `[fail] e2e failed ${suffix}`),
  ])
  const [selectedImage, selectedFailed] = await Promise.all([
    waitRecord(
      server,
      '/api/images',
      savedCreated.id,
      (record) => record.status === 'completed' && record.outputs.length > 0,
      'saved image',
    ),
    waitRecord(
      server,
      '/api/images',
      failedCreated.id,
      (record) => record.outputs.some((output) => output.status === 'failed'),
      'failed image',
    ),
  ])
  const pending = await createImageRecord(server, `e2e pending ${String(Date.now())}`)

  // The record id pins the tile, so another finished tile cannot answer the read.
  // The observer records an illegal checkbox from the first render until the end.
  const observerScript = await driver.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const recordId = ${JSON.stringify(pending.id)}
      window.__e2ePendingCheckbox = false
      const scan = () => {
        for (const tile of document.querySelectorAll('[data-demo-record]')) {
          if (tile.getAttribute('data-demo-record') !== recordId) continue
          if (tile.querySelector('[data-status-pill]') === null) continue
          if (tile.querySelector('[role="checkbox"]') !== null) {
            window.__e2ePendingCheckbox = true
          }
        }
      }
      window.__e2ePendingObserver = new MutationObserver(scan)
      window.__e2ePendingObserver.observe(document, { childList: true, subtree: true })
    })()`,
  })

  await openApp(context)
  await driver
    .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: observerScript.identifier })
    .catch(() => null)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')

  let pendingState

  try {
    pendingState = await driver.waitFor(
      `(() => {
        const tile = window.__e2e
          .all('[data-demo-record]')
          .find((node) => node.getAttribute('data-demo-record') === ${JSON.stringify(pending.id)})
        if (tile === undefined) return null
        return { found: true, hasCheckbox: tile.querySelector('[role="checkbox"]') !== null }
      })()`,
      30_000,
      'the pending image tile',
    )
  } catch (error) {
    throw new Error('The pending image tile was not found', { cause: error })
  }

  if (!pendingState.found) {
    throw new Error('The pending image tile was not found')
  }

  if (pendingState.hasCheckbox) {
    throw new Error('Pending image tile is selectable')
  }

  await selectRecords(driver, [selectedImage.input.prompt, selectedFailed.input.prompt])

  // The toolbar re-enables once fonts load and no other run holds it busy.
  await driver.waitFor(
    `(() => {
      if (document.fonts.status !== 'loaded') return false
      const button = window.__e2e
        .all('button')
        .find((node) => node.innerText.trim() === 'Download' && node.getClientRects().length > 0)
      return button !== undefined && !button.disabled
    })()`,
    15_000,
    'the download action',
  )

  const downloadLabel = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.trim() === 'Download')
    return button?.innerText.trim() ?? null
  })()`)

  if (downloadLabel !== 'Download') {
    throw new Error(`Selection bar shows ${String(downloadLabel)} for two selected records`)
  }

  const hasRemoveBackground = await driver.evaluate(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Remove BG')`,
  )

  if (hasRemoveBackground) {
    throw new Error('The selection bar still offers Remove BG')
  }

  await recordToasts(driver)
  await clickReadyToolbarButton(driver, 'Download')

  // The download clears the selection and the feed re-renders, so a live text
  // poll can miss this short toast. The observer keeps every toast it mounts.
  await driver.waitFor(
    `window.__e2eToasts.some((text) => text.includes('not finished, skipped'))`,
    15_000,
    'the skipped download toast',
  )

  // A finished selection action clears the bar, so the delete run starts fresh.
  await driver.waitFor(
    `(() => {
      const toolbar = document.querySelector('[role="toolbar"]')
      return toolbar === null || toolbar.inert === true
    })()`,
    15_000,
    'the selection to clear after download',
  )
  await selectRecords(driver, [selectedImage.input.prompt, selectedFailed.input.prompt])

  await driver.evaluate(`(() => {
    const button = window.__e2e.all('[aria-label]').find((node) => (node.getAttribute('aria-label') ?? '').startsWith('Delete selected'))
    if (button === undefined) return false
    button.click()
    return true
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="dialog"] button').some((node) => node.innerText.trim() === 'Delete')`,
    10_000,
    'the delete confirmation',
  )
  await driver.evaluate(`(() => {
    const button = window.__e2e.all('[role="dialog"] button').find((node) => node.innerText.trim() === 'Delete')
    if (button === undefined) return false
    button.click()
    return true
  })()`)
  await driver.waitFor(
    `(() => {
      const toolbar = document.querySelector('[role="toolbar"]')
      return toolbar === null || toolbar.inert === true
    })()`,
    30_000,
    'the selection to clear',
  )

  for (const record of [selectedImage, selectedFailed]) {
    const result = await server.api(`/api/images?ids=${record.id}`)

    if (result.items.length > 0) {
      throw new Error(`Image ${record.id} still exists after delete`)
    }
  }

  const pendingAfter = await server.api(`/api/images?ids=${pending.id}`)

  if (pendingAfter.items.length === 0) {
    throw new Error('Download or delete removed the pending image')
  }

  const didShowCheckbox = await driver.evaluate(`(() => {
    const seen = window.__e2ePendingCheckbox === true
    window.__e2ePendingObserver?.disconnect()
    return seen
  })()`)

  if (didShowCheckbox) {
    throw new Error('The pending image tile showed a selection checkbox')
  }
}

const BATCH_WAIT_MS = 30_000

/**
 * Waits until the grid renders a selectable tile for each seeded prompt.
 * Grid tiles carry the prompt in the checkbox aria-label, not as text.
 */
async function waitForSeededRecords(driver, prompts) {
  await driver.waitFor(
    `(() => {
      const boxes = window.__e2e.all('[role="checkbox"]')
      return ${JSON.stringify(prompts)}.every((prompt) => {
        return boxes.some((node) => (node.getAttribute('aria-label') ?? '').includes(prompt))
      })
    })()`,
    BATCH_WAIT_MS,
    'the seeded images',
  )
}

async function clickToolbarButton(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[role="toolbar"] button').find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${label} action in the selection bar`)
  }
}

async function waitForUpscaleVersion(server, recordId) {
  const deadline = Date.now() + BATCH_WAIT_MS

  while (Date.now() < deadline) {
    let stack = null

    try {
      stack = await server.api(`/api/edits/${recordId}`)
    } catch (error) {
      // An image with no edits yet answers 404 until the upscale writes its stack.
      if (!String(error).includes(': 404 ')) {
        throw error
      }
    }

    const version = stack?.versions.find((entry) => {
      return entry.label.startsWith('Upscale ')
    })

    if (version !== undefined) {
      return version
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 400)
    })
  }

  throw new Error(`No upscale version on ${recordId}`)
}

async function batchUpscale(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const prompts = [`e2e batch upscale ${stamp} a`, `e2e batch upscale ${stamp} b`]
  const records = []

  try {
    for (const prompt of prompts) {
      records.push(await seedImage(server, prompt))
    }

    await installBuiltinModel(server, 'realesr-x4v3')
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await waitForSeededRecords(driver, prompts)

    await selectRecords(driver, prompts)
    await clickToolbarButton(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      BATCH_WAIT_MS,
      'the upscale panel',
    )

    await driver.waitFor(
      `(() => {
        const button = window.__e2e.all('[data-upscale-popover] [aria-label="Upscale model"]')[0]
        return button !== undefined && !button.disabled
      })()`,
      BATCH_WAIT_MS,
      'the upscale model trigger',
    )
    await driver.click('[data-upscale-popover] [aria-label="Upscale model"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-model-option]')`,
      BATCH_WAIT_MS,
      'the upscale model list',
    )
    await driver.evaluate(`(() => {
      const row = window.__e2e.all('[data-model-option]')[0]
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover] [role="radio"]')`,
      BATCH_WAIT_MS,
      'the upscale targets',
    )
    await driver.evaluate(`(() => {
      const radio = window.__e2e.all('[data-upscale-popover] [role="radio"]').find((node) => node.innerText.trim().startsWith('2x'))
      if (radio === undefined) return false
      radio.click()
      return true
    })()`)

    await driver.waitFor(
      `(() => {
        const button = window.__e2e.all('[data-upscale-run]')[0]
        return button !== undefined && !button.disabled
      })()`,
      BATCH_WAIT_MS,
      'the upscale run button',
    )
    await driver.click('[data-upscale-run]')

    for (const record of records) {
      const version = await waitForUpscaleVersion(server, record.id)

      if (!version.label.startsWith('Upscale 2x')) {
        throw new Error(`The batch run used ${version.label}`)
      }
    }
  } finally {
    for (const record of records) {
      await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

async function batchReference(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  // The live model takes 14 references. Two fill the bar, eleven leave one free
  // slot, and the last two prove the batch stops at the cap.
  const prompts = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o'].map(
    (suffix) => {
      return `e2e batch reference ${stamp} ${suffix}`
    },
  )
  const records = []

  try {
    for (const prompt of prompts) {
      records.push(await seedImage(server, prompt))
    }

    await openApp(context)
    // The windowed grid mounts only the visible rows and two more, so zoom out
    // to fit all fifteen tiles before selecting them.
    await driver.evaluate(
      `localStorage.setItem(${JSON.stringify(STORAGE_KEYS.imageView)}, ${JSON.stringify(JSON.stringify({ state: { view: 'grid', zoom: 0, filters: {} }, version: 1 }))})`,
    )
    await driver.reload()
    await driver.waitFor(
      `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
      30_000,
      'the app after the view reset',
    )
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await waitForSeededRecords(driver, prompts)

    await driver.click('[data-image-prompt-bar] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Search models"]')`,
      BATCH_WAIT_MS,
      'the image model picker',
    )
    const picked = await driver.evaluate(`(() => {
      const row = window.__e2e.all('button').find((node) => {
        if (node.closest('[data-model-chip]') !== null) return false
        return node.innerText.trim().split('\\n')[0].trim() === 'Nano Banana 2.1'
      })
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    if (!picked) {
      throw new Error('No Nano Banana 2.1 model row')
    }

    await driver.waitFor(
      `!window.__e2e.exists('[aria-label="Search models"]')`,
      BATCH_WAIT_MS,
      'the image model picker to close',
    )

    for (const [index, prompt] of prompts.slice(0, 2).entries()) {
      await selectRecords(driver, [prompt])
      await clickToolbarButton(driver, 'Reference')
      await driver.waitFor(
        `window.__e2e.all('[data-image-references] [data-reference-id]').length === ${String(index + 1)}`,
        BATCH_WAIT_MS,
        'the reference tile',
      )
    }

    await selectRecords(driver, prompts.slice(2, 13))
    await clickToolbarButton(driver, 'Reference')
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] [data-reference-id]').length === 13`,
      BATCH_WAIT_MS,
      'the thirteenth reference tile',
    )

    await selectRecords(driver, prompts.slice(13))
    await clickToolbarButton(driver, 'Reference')
    await driver.waitFor(
      `document.body.innerText.includes('Added 1 of 2. Nano Banana 2.1 takes up to 14 references.')`,
      BATCH_WAIT_MS,
      'the reference cap toast',
    )
    // The item that did not fit stays selected, and the selection bar covers the prompt bar.
    await driver.waitFor(
      `document.body.innerText.includes('1 selected')`,
      BATCH_WAIT_MS,
      'the item without a slot to stay selected',
    )
    await clearSelection(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] [data-reference-id]').length === 14`,
      BATCH_WAIT_MS,
      'the fourteenth reference tile',
    )
  } finally {
    for (const record of records) {
      await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

async function toolbarLabels(driver) {
  return driver.waitFor(
    `(() => {
      const toolbar = document.querySelector('[role="toolbar"]')
      if (toolbar === null || toolbar.inert === true) return null
      const labels = [...toolbar.querySelectorAll('button')].map((node) => {
        return (node.getAttribute('aria-label') ?? node.innerText.trim()).trim()
      })
      return labels.length === 5 ? labels : null
    })()`,
    BATCH_WAIT_MS,
    'the selection bar actions',
  )
}

async function clearSelection(driver) {
  await driver.evaluate(`(() => {
    const button = window.__e2e.all('[aria-label]').find((node) => node.getAttribute('aria-label') === 'Clear selection')
    if (button === undefined) return false
    button.click()
    return true
  })()`)
  await driver.waitFor(
    `(() => {
      const toolbar = document.querySelector('[role="toolbar"]')
      return toolbar === null || toolbar.inert === true
    })()`,
    BATCH_WAIT_MS,
    'the selection to clear',
  )
}

async function exactActions(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const imagePrompts = [`e2e exact image ${stamp} a`, `e2e exact image ${stamp} b`]
  const videoPrompts = [`e2e exact video ${stamp} a`, `e2e exact video ${stamp} b`]
  const images = []
  const videos = []

  try {
    for (const prompt of imagePrompts) {
      images.push(await seedImage(server, prompt))
    }

    for (const prompt of videoPrompts) {
      videos.push(await seedVideo(server, prompt, { duration: 5 }))
    }

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await waitForSeededRecords(driver, imagePrompts)
    await selectRecords(driver, imagePrompts)

    const imageLabels = await toolbarLabels(driver)

    if (
      JSON.stringify(imageLabels) !==
      JSON.stringify([
        'Reference',
        'Upscale',
        'Download',
        'Delete selected images',
        'Clear selection',
      ])
    ) {
      throw new Error(`The image selection bar shows ${JSON.stringify(imageLabels)}`)
    }

    await clearSelection(driver)
    await gotoTab(driver, 'Video')
    await setView(driver, 'List')
    await waitForSeededRecords(driver, videoPrompts)
    await selectRecords(driver, videoPrompts)

    const videoLabels = await toolbarLabels(driver)

    if (
      JSON.stringify(videoLabels) !==
      JSON.stringify([
        'Reference',
        'Upscale',
        'Download',
        'Delete selected videos',
        'Clear selection',
      ])
    ) {
      throw new Error(`The video selection bar shows ${JSON.stringify(videoLabels)}`)
    }
  } finally {
    for (const record of images) {
      await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
    }

    for (const record of videos) {
      await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

export const widths = [1440]

export const globs = ['src/features/history/**']

export const selectionCases = [
  {
    name: 'selection/mixed-download-delete',
    run: mixedSelection,
    // Image records wait in the submit grace stage, so this holds the tile pending.
    // The hold covers the assertion and the observer and keeps the case under 20 s.
    needsSeed: false,
    serverEnv: { E2E_SUBMIT_GRACE_MS: '8000' },
  },
  {
    name: 'selection/batch-upscale',
    run: batchUpscale,
  },
  {
    name: 'selection/batch-reference',
    run: batchReference,
  },
  {
    name: 'selection/exact-actions',
    run: exactActions,
  },
]
