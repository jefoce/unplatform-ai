import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { installBuiltinModel, seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function resultLineScript() {
  return `(() => {
    const panel = document.querySelector('[data-upscale-popover]')
    if (panel === null) return null
    const line = [...panel.querySelectorAll('p')].find((node) => {
      const text = node.innerText.trim()
      return text.startsWith('Result') || text === 'Mixed sizes'
    })
    return line === undefined ? null : { text: line.innerText.trim(), title: line.getAttribute('title') }
  })()`
}

function pickTargetScript(target) {
  return `(() => {
    const radio = [...document.querySelectorAll('[data-upscale-popover] [role="radio"]')].find((node) => {
      return node.innerText.trim().startsWith(${JSON.stringify(target)})
    })
    if (radio === undefined) return false
    radio.click()
    return true
  })()`
}

function parseSize(text) {
  const match = text.match(/(\d+)\s*×\s*(\d+)/)

  if (match === null) {
    throw new Error(`No size in "${text}"`)
  }

  return { width: Number(match[1]), height: Number(match[2]) }
}

function sameSize(left, right) {
  return left.width === right.width && left.height === right.height
}

function assertShown(shown, expected, label) {
  if (!sameSize(shown, expected)) {
    throw new Error(
      `${label}: menu said ${shown.width}×${shown.height} but expected ${expected.width}×${expected.height}`,
    )
  }
}

async function chooseUpscale(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
  await driver.waitFor(
    `(() => {
      const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
        return node.innerText.trim() === 'Upscale'
      })
      if (item === undefined || item.disabled) return false
      item.click()
      return true
    })()`,
    WAIT_MS,
    'the Upscale menu item',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the upscale panel',
  )
}

async function readResult(driver, target) {
  await driver.waitFor(pickTargetScript(target), WAIT_MS, `the ${target} target`)

  try {
    return await driver.waitFor(resultLineScript(), WAIT_MS, 'the Result line')
  } catch (error) {
    throw new Error('The Result line was not found', { cause: error })
  }
}

async function runAt(driver, target) {
  const result = await readResult(driver, target)
  await driver.click('[data-upscale-popover] [data-upscale-run]')
  await driver.waitFor(
    `!window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the panel to close on run',
  )

  return result
}

async function versionIds(server, recordId) {
  const stack = await server.api(`/api/edits/${recordId}`).catch((error) => {
    if (String(error).includes('404')) {
      return { versions: [] }
    }

    throw error
  })

  return new Set(
    stack.versions.map((version) => {
      return version.id
    }),
  )
}

async function waitNewVersion(server, recordId, before) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`)
    const created = stack.versions.filter((version) => {
      return !before.has(version.id) && version.status === 'completed'
    })

    if (created.length > 0) {
      return created[created.length - 1]
    }

    await sleep(POLL_MS)
  }

  throw new Error('No new version after the upscale run')
}

async function viewVersion(driver, versionId) {
  const rowSelector = `[data-edit-version="${versionId}"]`
  const state = await driver.waitFor(
    `(() => {
      const row = document.querySelector(${JSON.stringify(rowSelector)})
      if (row === null) return null
      if (row.getAttribute('data-edit-current') === 'true') return 'shown'
      return row.querySelector('[data-version-open]') === null ? null : 'open'
    })()`,
    WAIT_MS,
    `the ${versionId} version row`,
  )

  if (state === 'shown') {
    return
  }

  await driver.click(`${rowSelector} [data-version-open]`)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`${rowSelector}[data-edit-current="true"]`)})`,
    WAIT_MS,
    `the ${versionId} version shown`,
  )
}

async function openRecord(driver, tile) {
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the record tile')
  await driver.click(`${tile} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
}

async function assertRunSize(params) {
  const { server, recordId, before, shown, label } = params
  const version = await waitNewVersion(server, recordId, before)
  const saved = { width: version.width, height: version.height }

  if (!sameSize(saved, shown)) {
    throw new Error(
      `${label}: menu said ${shown.width}×${shown.height} but saved ${saved.width}×${saved.height}`,
    )
  }

  return version
}

/**
 * The menu Result must come from the viewed version, not the saved output.
 * V1 doubles, then viewing V2 doubles again from V2.
 */
async function resultSizeFollowsVersion(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e result size ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = `#history-item-${output.id}`

  try {
    await installBuiltinModel(server, 'realesr-x4v3')
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openRecord(driver, tile)

    await chooseUpscale(driver)
    const beforeV1 = await versionIds(server, record.id)
    const v1 = parseSize((await runAt(driver, '2x')).text)
    const v1Version = await assertRunSize({
      server,
      recordId: record.id,
      before: beforeV1,
      shown: v1,
      label: 'V1 2x',
    })

    await viewVersion(driver, v1Version.id)
    await chooseUpscale(driver)
    const v2Result = await readResult(driver, '2x')
    const v2 = parseSize(v2Result.text)
    const expectedFromV2 = { width: v1.width * 2, height: v1.height * 2 }

    if (!sameSize(v2, expectedFromV2)) {
      throw new Error(
        `Viewing V2 shows Result ${v2.width}×${v2.height}, expected ${expectedFromV2.width}×${expectedFromV2.height}`,
      )
    }

    const beforeV2 = await versionIds(server, record.id)
    await driver.click('[data-upscale-popover] [data-upscale-run]')
    await driver.waitFor(
      `!window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the panel to close on run',
    )
    await assertRunSize({
      server,
      recordId: record.id,
      before: beforeV2,
      shown: v2,
      label: 'V2 2x',
    })

    console.log(
      `upscale result size follows the viewed version: ${String(v1.width)} then ${String(v2.width)}`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => {
      return null
    })
  }
}

/**
 * The video menu Result must equal the scaled saved version at one scale.
 * A fresh record starts from the source so the saved size is source * scale.
 */
async function videoUpscaleAt(context, scale, label) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e video ${label} result size ${String(Date.now())}`)
  const source = { width: record.output?.width, height: record.output?.height }

  if (source.width === undefined || source.height === undefined) {
    throw new Error('The seeded video has no saved size')
  }

  try {
    await installBuiltinModel(server, 'realesr-x4v3')
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await openRecord(driver, `#history-item-${record.id}`)

    await chooseUpscale(driver)
    const before = await versionIds(server, record.id)
    const shown = parseSize((await runAt(driver, `${scale}x`)).text)
    assertShown(
      shown,
      { width: source.width * scale, height: source.height * scale },
      `video ${label}`,
    )
    await assertRunSize({ server, recordId: record.id, before, shown, label: `video ${label}` })

    console.log(
      `video ${label} upscale result size: ${String(shown.width)}×${String(shown.height)}`,
    )
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => {
      return null
    })
  }
}

async function videoResultSize2x(context) {
  await videoUpscaleAt(context, 2, '2x')
}

async function videoResultSize4x(context) {
  await videoUpscaleAt(context, 4, '4x')
}

async function waitForSeedTiles(driver, prompts) {
  await driver.waitFor(
    `(() => {
      const boxes = window.__e2e.all('[role="checkbox"]')
      return ${JSON.stringify(prompts)}.every((prompt) => {
        return boxes.some((node) => {
          return (node.getAttribute('aria-label') ?? '').includes(prompt)
        })
      })
    })()`,
    WAIT_MS,
    'the seeded records',
  )
}

async function selectRecords(driver, prompts) {
  const clicked = await driver.evaluate(`(() => {
    let count = 0
    for (const prompt of ${JSON.stringify(prompts)}) {
      const box = window.__e2e.all('[role="checkbox"]').find((node) => {
        return (node.getAttribute('aria-label') ?? '').includes(prompt)
      })
      if (box === undefined) continue
      box.click()
      count += 1
    }
    return count
  })()`)

  if (clicked !== prompts.length) {
    throw new Error(`Selected ${String(clicked)} of ${String(prompts.length)} records`)
  }
}

async function clickToolbarButton(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[role="toolbar"] button').find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${label} action in the selection bar`)
  }
}

/**
 * Two selected sizes differ, so the panel says Mixed sizes and lists both.
 */
async function selectionShowsMixedSizes(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const prompts = [`e2e mixed size a ${stamp}`, `e2e mixed size b ${stamp}`]
  const records = []

  try {
    records.push(await seedImage(server, prompts[0], { resolution: '1K' }))
    records.push(await seedImage(server, prompts[1], { resolution: '2K' }))
    await installBuiltinModel(server, 'realesr-x4v3')
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await waitForSeedTiles(driver, prompts)
    await selectRecords(driver, prompts)
    await clickToolbarButton(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the selection upscale panel',
    )

    const sizes = records.map((record) => {
      const output = record.outputs.find((entry) => {
        return entry.status === 'saved'
      })

      if (output === undefined) {
        throw new Error('A seeded image has no saved output')
      }

      return { width: output.width * 2, height: output.height * 2 }
    })
    const line = await driver.evaluate(resultLineScript())

    if (line === null) {
      throw new Error('The selection panel has no Result line')
    }

    if (sameSize(sizes[0], sizes[1])) {
      const expected = `Result ${String(sizes[0].width)} × ${String(sizes[0].height)}`

      if (line.text !== expected) {
        throw new Error(`Selection Result is "${line.text}", expected "${expected}"`)
      }
    } else {
      if (line.text !== 'Mixed sizes') {
        throw new Error(`Selection Result is "${line.text}", expected "Mixed sizes"`)
      }

      const expectedTitle = sizes
        .map((size) => {
          return `Result ${String(size.width)} × ${String(size.height)}`
        })
        .join(', ')

      if (line.title !== expectedTitle) {
        throw new Error(`Selection tooltip is "${line.title}", expected "${expectedTitle}"`)
      }
    }

    console.log(`selection upscale sizes: ${JSON.stringify(sizes)}`)
  } finally {
    for (const record of records) {
      await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => {
        return null
      })
    }
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/tools/upscale/**',
  'src/features/tools/panels/**',
  'src/features/tools/upscale-*.tsx',
  'src/features/history/selection/**',
]

export const upscaleResultSizeCases = [
  {
    name: 'tools/upscale-result-size',
    run: resultSizeFollowsVersion,
  },
  {
    name: 'tools/upscale-result-size-video-2x',
    run: videoResultSize2x,
  },
  {
    name: 'tools/upscale-result-size-video-4x',
    run: videoResultSize4x,
  },
  {
    name: 'selection/upscale-result-size-mixed',
    run: selectionShowsMixedSizes,
  },
]
