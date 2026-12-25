import { createServer } from 'node:http'
import path from 'node:path'

import { captureDpr2, clickLabelPrefix, confirmDialog, openApp } from '../lib/dom.mjs'
import { startServer } from '../lib/server.mjs'

const WAIT_MS = 20_000
const LIB_DIR = path.resolve(import.meta.dirname, '../lib')
const KEY_INPUT = 'input[name="OPENROUTER_API_KEY"]'
const ACCOUNTS = [
  { id: 'a'.repeat(32), name: 'Home account' },
  { id: 'b'.repeat(32), name: 'Work account' },
]

export const widths = [1440]

export const globs = [
  'src/app/api/connections/**',
  'src/core/api/connections.ts',
  'src/features/settings/ConnectRow.tsx',
  'src/features/settings/OpenRouter*',
  'src/features/settings/R2*',
  'src/features/settings/SecretSection.tsx',
  'src/features/settings/use-openrouter-connect.ts',
  'src/features/settings/use-r2-connect.ts',
  'src/server/connections/**',
  'src/server/sign-in/**',
  'tests/e2e/lib/connect-proxy.cjs',
]

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

/** The key exchange of OpenRouter, and a Cloudflare login with two accounts. */
function answerOf(pathname, isR2On) {
  if (pathname === '/openrouter.ai/api/v1/auth/keys') {
    return [200, { key: 'sk-or-v1-e2e' }]
  }

  if (pathname.endsWith('/user/tokens/verify')) {
    return [200, { success: true, errors: [], result: { id: 'token-id', status: 'active' } }]
  }

  if (pathname.endsWith('/client/v4/accounts')) {
    return [200, { success: true, errors: [], result: ACCOUNTS }]
  }

  if (isR2On) {
    return [200, { success: true, errors: [], result: {} }]
  }

  const error = { code: 10_042, message: 'Please enable R2 through the Cloudflare Dashboard.' }

  return [403, { success: false, errors: [error], result: null }]
}

/** Runs `body` against its own app server, with stand-ins for both sites. */
async function withSites(context, body) {
  const calls = []
  let isR2On = false

  const sites = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://127.0.0.1')
    const [status, answer] = answerOf(pathname, isR2On)

    calls.push(`${request.method} ${pathname}`)

    // The test file of the app. S3 answers these with an empty body.
    if (pathname.includes('.r2.cloudflarestorage.com')) {
      request.resume()
      response.writeHead(request.method === 'DELETE' ? 204 : 200).end()

      return
    }

    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify(answer))
  })

  await new Promise((resolve) => {
    sites.listen(0, '127.0.0.1', resolve)
  })

  const preloads = ['outbound-guard.cjs', 'connect-proxy.cjs'].map((name) => {
    return `--require ${path.join(LIB_DIR, name)}`
  })

  let server = null

  try {
    server = await startServer({
      serverEnv: {
        E2E_CONNECT_SITES: `http://127.0.0.1:${String(sites.address().port)}`,
        NODE_OPTIONS: preloads.join(' '),
      },
    })
    await body(
      { ...context, server },
      {
        calls,
        turnOnR2: () => {
          isR2On = true
        },
      },
    )
  } finally {
    await server?.stop()
    sites.closeAllConnections()
    sites.close()
  }
}

/** Opens Settings and catches the pages the app wants to open in the browser. */
async function openSettings(context) {
  const { driver } = context

  await openApp(context)
  await driver.evaluate(
    `window.__opened = []; window.open = (url) => { window.__opened.push(String(url)); return null }`,
  )
  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Connect OpenRouter"]')`,
    WAIT_MS,
    'the Connect button of OpenRouter',
  )
}

function dialogHas(text) {
  return `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(text)}))`
}

async function clickInDialog(driver, label) {
  const isClicked = await driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('[role="dialog"] button')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)} && !node.disabled
    })
    button?.scrollIntoView({ block: 'center' })
    button?.click()
    return button !== undefined
  })()`)

  assert(isClicked, `No enabled ${label} button in Settings`)
}

async function openedPage(driver, host) {
  const read = `window.__opened.find((url) => new URL(url).hostname === ${JSON.stringify(host)})`

  await driver.waitFor(`${read} !== undefined`, WAIT_MS, `the page on ${host}`)

  return new URL(await driver.evaluate(read))
}

async function isKeySet(server, name) {
  const { keys } = await server.api('/api/settings/secrets')

  return keys[name].set
}

async function connectsOpenRouter(context) {
  await withSites(context, async (own) => {
    const { driver, server, width, height } = own

    await openSettings(own)
    await captureDpr2({ driver, width, height, name: 'connect-openrouter-start' })
    await driver.click('[aria-label="Connect OpenRouter"]')

    const page = await openedPage(driver, 'openrouter.ai')

    assert(page.searchParams.get('limit') === '10', 'The spend limit was not suggested')
    assert(page.searchParams.get('expiration') === '30-days', 'The end was not suggested')
    await driver.waitFor(dialogHas('Waiting for you to approve it'), WAIT_MS, 'the waiting line')

    const back = new URL(page.searchParams.get('callback_url'))

    back.search = new URLSearchParams({ code: 'e2e', state: page.searchParams.get('state') })
    const text = await (await fetch(back)).text()

    assert(text.includes('OpenRouter is connected'), `The browser page says: ${text}`)
    await driver.waitFor(dialogHas('Disconnect'), WAIT_MS, 'the connected account')
    assert(await isKeySet(server, 'OPENROUTER_API_KEY'), 'The key was not saved')
    await captureDpr2({ driver, width, height, name: 'connect-openrouter-done' })

    await clickInDialog(driver, 'Disconnect')
    await confirmDialog(driver, 'Disconnect OpenRouter?', 'Disconnect')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Connect OpenRouter"]')`,
      WAIT_MS,
      'the Connect button after Disconnect',
    )
    assert(!(await isKeySet(server, 'OPENROUTER_API_KEY')), 'Disconnect kept the key')
  })
}

/** Keys typed by hand and a sign-in never fight over the same place. */
async function blocksWhileTyping(context) {
  await withSites(context, async (own) => {
    const { driver } = own

    await openSettings(own)
    await clickInDialog(driver, 'Enter keys by hand')
    await driver.waitFor(`window.__e2e.exists('${KEY_INPUT}')`, WAIT_MS, 'the key field')
    await driver.typeInto(KEY_INPUT, 'sk-or-v1-typed')
    await driver.waitFor(dialogHas('Save or undo the keys you typed'), WAIT_MS, 'the reason')
    assert(
      !(await driver.evaluate(`window.__e2e.exists('[aria-label="Connect OpenRouter"]')`)),
      'Connect is offered over an unsaved key',
    )
  })
}

async function guidesR2(context) {
  await withSites(context, async (own, { calls, turnOnR2 }) => {
    const { driver, server, width, height } = own
    const field = 'input[placeholder="Paste it here"]'

    await openSettings(own)
    await driver.click('[aria-label="Connect Cloudflare"]')
    await driver.waitFor(dialogHas('in all your accounts'), WAIT_MS, 'what the token can reach')
    assert(
      (await driver.evaluate('window.__opened.length')) === 0,
      'Cloudflare opened before the app said what the token can reach',
    )
    await driver.evaluate(`document.querySelector('${field}').scrollIntoView({ block: 'center' })`)
    await captureDpr2({ driver, width, height, name: 'connect-r2-start' })
    await clickInDialog(driver, 'Open Cloudflare')

    const page = await openedPage(driver, 'dash.cloudflare.com')

    assert(
      page.searchParams.get('permissionGroupKeys').includes('workers_r2'),
      'The permission is missing in the link',
    )
    await driver.waitFor(`window.__e2e.exists('${field}')`, WAIT_MS, 'the token field')
    await driver.typeInto(field, 'cfut_e2e')
    await clickInDialog(driver, 'Set up')
    await driver.waitFor(dialogHas('Work account'), WAIT_MS, 'the choice of accounts')
    assert(!calls.some((call) => call.startsWith('POST')), 'A bucket was made before the choice')
    await captureDpr2({ driver, width, height, name: 'connect-r2-accounts' })

    await clickInDialog(driver, 'Work account')
    await driver.waitFor(dialogHas('R2 is not turned on yet'), WAIT_MS, 'the hint to turn on R2')
    assert(calls.at(-1).includes(ACCOUNTS[1].id), 'The other account was used')
    assert(!(await isKeySet(server, 'R2_BUCKET')), 'Keys were saved without a bucket')
    await captureDpr2({ driver, width, height, name: 'connect-r2-turned-off' })

    turnOnR2()
    await clickInDialog(driver, 'Try again')
    await driver.waitFor(dialogHas('Work account'), WAIT_MS, 'the choice of accounts again')
    await clickInDialog(driver, 'Work account')
    await driver.waitFor(`!window.__e2e.exists('${field}')`, WAIT_MS, 'the finished setup')
    await driver.waitFor(dialogHas('Disconnect'), WAIT_MS, 'the connected account')
    assert(await isKeySet(server, 'R2_BUCKET'), 'The keys were not saved')

    const files = calls
      .filter((call) => call.includes('.r2.cloudflarestorage.com'))
      .map((call) => call.split(' ')[0])

    assert(files.join(' ') === 'PUT HEAD DELETE', `The test file saw ${files.join(' ')}`)
  })
}

export const connectAccountsCases = [
  {
    name: 'settings/connect-openrouter',
    run: connectsOpenRouter,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'settings/connect-unsaved-key',
    run: blocksWhileTyping,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'settings/connect-r2',
    run: guidesR2,
    needsSeed: false,
    fresh: true,
  },
]
