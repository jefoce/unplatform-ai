import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { removeTempDir, TEMP_BASE } from './cdp.mjs'
import { clickLabelPrefix, clickWhenReady, gotoTab, openApp } from './dom.mjs'
import { ENGINE_URL, sha256Of, startMlxSites } from './mlx-sites.mjs'
import { startServer } from './server.mjs'

const LIB_DIR = import.meta.dirname
const RELEASE_FILE = path.resolve(LIB_DIR, '../../../src/core/mlx/engine-release.json')
const FAKE_WORKER = path.join(LIB_DIR, 'mlx-fake-worker.mjs')
const PRELOADS = ['outbound-guard.cjs', 'mlx-site-proxy.cjs']
const POLL_MS = 100

export const WAIT_MS = 30_000
export const MLX_VERSION = JSON.parse(await fs.readFile(RELEASE_FILE, 'utf8')).version
export const KLEIN = 'black-forest-labs/FLUX.2-klein-4B'

export const SECTION = '[data-mlx-section]'
export const BAR = '[data-image-prompt-bar]'

export function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function shellQuoted(text) {
  return `'${text.replaceAll("'", String.raw`'\''`)}'`
}

/** The files the app looks for, with a script where the archive has Python. */
async function writeEngine(dir) {
  const python = path.join(dir, 'python/bin/python3.12')
  const command = [process.execPath, FAKE_WORKER].map(shellQuoted).join(' ')

  await fs.mkdir(path.dirname(python), { recursive: true })
  await fs.writeFile(path.join(dir, 'worker.py'), '# stand-in\n')
  await fs.writeFile(python, `#!/bin/sh\nexec ${command} "$@"\n`, { mode: 0o755 })
}

async function engineArchive(root) {
  const dir = path.join(root, 'engine')
  const file = path.join(root, 'engine.tar.gz')

  await writeEngine(dir)
  execFileSync('/usr/bin/tar', ['-czf', file, '-C', dir, '.'])

  return fs.readFile(file)
}

/** `model.json` of an installed model. `weightGb` is only a number, no such file is made. */
export function installedModel(id, extra = {}) {
  const { weightGb = 2, ...fields } = extra
  const now = '2026-12-01T00:00:00.000Z'

  return {
    id,
    repoId: `e2e/${id}`,
    revision: 'a'.repeat(40),
    layoutId: 'flux2-klein',
    runtime: 'mflux',
    base: KLEIN,
    kind: 'image',
    name: id,
    icon: 'bfl',
    files: [{ path: 'transformer/0.safetensors', bytes: weightGb * 1e9, sha256: null }],
    licenseName: 'apache-2.0',
    acceptedLicenseAt: now,
    addedAt: now,
    installedAt: now,
    ...fields,
  }
}

async function seedModels(storageRoot, models) {
  for (const model of models) {
    const dir = path.join(storageRoot, 'engines/mlx-models', model.id)

    await fs.mkdir(path.join(dir, 'files'), { recursive: true })
    await fs.writeFile(path.join(dir, 'model.json'), JSON.stringify(model))
  }
}

/** Polls until `read` returns something other than null. */
export async function poll(read, label) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const value = await read()

    if (value !== null) {
      return value
    }

    await new Promise((resolve) => {
      setTimeout(resolve, POLL_MS)
    })
  }

  throw new Error(`Timed out waiting for ${label}`)
}

/**
 * Runs `body` against its own app server with the stand-in engine, the stand-in sites and an
 * empty storage folder. `engineVersion` is the engine on disk, null for none.
 */
export async function withMlx(context, options, body) {
  const { engineVersion = MLX_VERSION, models = [], serverEnv = {}, prepare } = options

  await fs.mkdir(TEMP_BASE, { recursive: true })

  const storageRoot = await fs.mkdtemp(path.join(TEMP_BASE, 'mlx-storage-'))
  const archiveRoot = await fs.mkdtemp(path.join(TEMP_BASE, 'mlx-engine-'))
  const sites = await startMlxSites()
  let server = null

  try {
    const archive = await engineArchive(archiveRoot)

    sites.setEngine(archive)

    if (engineVersion !== null) {
      await writeEngine(path.join(storageRoot, 'engines/mlx', engineVersion))
    }

    await seedModels(storageRoot, models)
    await prepare?.({ storageRoot, sites })

    const release = {
      archiveUrl: ENGINE_URL,
      archiveBytes: archive.length,
      archiveSha256: sha256Of(archive),
    }

    const preloads = PRELOADS.map((name) => {
      return `--require ${path.join(LIB_DIR, name)}`
    })

    server = await startServer({
      storageRoot,
      serverEnv: {
        CUSTOM_ENDPOINT_MOCK: null,
        MLX_MOCK: '1',
        MLX_MOCK_RELEASE: JSON.stringify(release),
        E2E_MLX_SITES: sites.origin,
        NODE_OPTIONS: preloads.join(' '),
        ...serverEnv,
      },
    })

    await body({ ...context, server, sites, archive, storageRoot })

    const blocked = server.logs.join('').match(/\[e2e-outbound\] blocked \S+/)

    assert(blocked === null, `The app called an outside address: ${String(blocked)}`)
  } catch (error) {
    throw new Error(`${error.message}\n${server?.diagnostics() ?? ''}`, { cause: error })
  } finally {
    await server?.stop()
    await sites.stop()
    await removeTempDir(storageRoot)
    await removeTempDir(archiveRoot)
  }
}

/** Every message the app sent to the engine, in order. */
export async function engineMessages(storageRoot, type) {
  const file = path.join(storageRoot, 'mlx-messages.jsonl')
  const text = await fs.readFile(file, 'utf8').catch(() => '')

  return text
    .split('\n')
    .filter((line) => {
      return line !== ''
    })
    .map((line) => {
      return JSON.parse(line)
    })
    .filter((message) => {
      return message.type === type
    })
}

/** Lets runs with `[hold]` in the prompt go on. */
export async function letRunsFinish(storageRoot) {
  await fs.writeFile(path.join(storageRoot, 'mlx-go'), '')
}

export async function openEngineSettings(driver) {
  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(`window.__e2e.exists('${SECTION}')`, WAIT_MS, 'the MLX section')
}

export async function closeSettings(driver) {
  await driver.pressKey('Escape')
  await driver.waitFor(`!window.__e2e.exists('${SECTION}')`, WAIT_MS, 'Settings to close')
}

export async function waitEngine(driver, state) {
  await driver.waitFor(
    `window.__e2e.exists('[data-mlx-engine-state="${state}"]')`,
    WAIT_MS,
    `the engine to be ${state}`,
  )
}

export async function waitModel(driver, id, state) {
  await driver.waitFor(
    `window.__e2e.exists('[data-mlx-model="${id}"][data-mlx-model-state="${state}"]')`,
    WAIT_MS,
    `${id} to be ${state}`,
  )
}

/** Clicks an enabled button inside `scope` by its text or label. */
export async function clickIn(driver, scope, label) {
  await driver.waitFor(
    `(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find((node) => {
        return !node.disabled && [node.innerText.trim(), node.getAttribute('aria-label')].includes(${JSON.stringify(label)})
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`,
    WAIT_MS,
    `an enabled ${label} button in ${scope}`,
  )
}

/** Waits for the window with this name and returns a selector for it. */
export async function openDialog(driver, name) {
  await driver.waitFor(
    `(() => {
      const dialog = window.__e2e.all('[role="dialog"]').find((node) => {
        return document.getElementById(node.getAttribute('aria-labelledby'))?.innerText.trim() === ${JSON.stringify(name)}
      })
      if (dialog === undefined) return false
      dialog.dataset.e2eDialog = ${JSON.stringify(name)}
      return true
    })()`,
    WAIT_MS,
    `the ${name} window`,
  )

  return `[data-e2e-dialog="${name}"]`
}

export async function waitGone(driver, selector) {
  await driver.waitFor(
    `document.querySelector(${JSON.stringify(selector)}) === null`,
    WAIT_MS,
    `${selector} to go`,
  )
}

/** Turns on the switch with this text. */
export async function switchOn(driver, scope, text) {
  await driver.waitFor(
    `(() => {
      const label = [...document.querySelectorAll(${JSON.stringify(`${scope} label`)})].find((node) => node.innerText.trim() === ${JSON.stringify(text)})
      const control = label?.querySelector('[role="switch"]')
      if (control === undefined || control === null) return false
      if (control.getAttribute('aria-checked') === 'true') return true
      control.click()
      return false
    })()`,
    WAIT_MS,
    `${text} to be on`,
  )
}

export async function waitText(driver, scope, text) {
  await driver.waitFor(
    `[...document.querySelectorAll(${JSON.stringify(scope)})].some((node) => node.innerText.includes(${JSON.stringify(text)}))`,
    WAIT_MS,
    `"${text}" in ${scope}`,
  )
}

/** Moves a slider with one key press, the way a keyboard user does. */
export async function pressSlider(driver, label, key) {
  const selector = `[role="slider"][aria-label="${label}"]`

  await driver.waitFor(`window.__e2e.exists('${selector}')`, WAIT_MS, `the ${label} slider`)
  await driver.focus(selector)
  await driver.pressKey(key)
}

export async function pickModel(driver, name) {
  const bar = `${BAR} [data-model-chip]`

  await clickWhenReady(driver, bar)
  await driver.waitFor(
    `(() => {
      if (!window.__e2e.exists('[aria-label="Search models"]')) return false
      const row = window.__e2e.all('button[aria-pressed]').find((node) => node.innerText.includes(${JSON.stringify(name)}))
      if (row === undefined || row.disabled) return false
      row.click()
      return true
    })()`,
    WAIT_MS,
    `the ${name} row in the model picker`,
  )
  await driver.waitFor(
    `document.querySelector('${bar}')?.innerText.includes(${JSON.stringify(name)}) === true`,
    WAIT_MS,
    `${name} as the chosen model`,
  )
}

/** The Image tab of a fresh app with one MLX model picked. */
export async function openImageTab(context, name) {
  await openApp(context)
  await gotoTab(context.driver, 'Image')
  await pickModel(context.driver, name)
}

export async function imageRecords(server) {
  const { items } = await server.api('/api/images')

  return items
}
