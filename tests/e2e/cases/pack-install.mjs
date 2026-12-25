import { captureDpr2, clickLabelPrefix, openApp } from '../lib/dom.mjs'
import { startFakeComfy } from '../lib/fake-comfy.mjs'

const WAIT_MS = 20_000
const URL_INPUT = '[role="dialog"] input[placeholder="http://127.0.0.1:8188"]'
const COMMAND = 'comfy node install unplatform-ai-provider-node'

export const widths = [1440]

export const globs = [
  'src/app/api/endpoints/**',
  'src/core/api/pack-install.ts',
  'src/features/settings/Endpoint*',
  'src/features/settings/PackInstallPanel.tsx',
  'src/server/services/endpoint-test*',
  'src/server/services/pack-*',
  'tests/e2e/lib/fake-comfy.mjs',
]

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

/** The form of the new endpoint: the closest box around its URL that also holds the Test button. */
function inForm(body) {
  return `(() => {
    const labelOf = (button) => button.innerText.trim()
    const buttons = (node) => [...node.querySelectorAll('button')]
    let form = [...document.querySelectorAll(${JSON.stringify(URL_INPUT)})].at(-1)?.parentElement ?? null
    while (form !== null && !buttons(form).some((button) => labelOf(button) === 'Test')) {
      form = form.parentElement
    }
    if (form === null) return false
    ${body}
  })()`
}

function hasText(text) {
  return inForm(`return form.innerText.includes(${JSON.stringify(text)})`)
}

function hasButton(label) {
  return inForm(
    `return buttons(form).some((button) => labelOf(button) === ${JSON.stringify(label)})`,
  )
}

async function clickInForm(driver, label) {
  const isClicked = await driver.evaluate(
    inForm(`
      const button = buttons(form).find((node) => labelOf(node) === ${JSON.stringify(label)} && !node.disabled)
      button?.click()
      return button !== undefined
    `),
  )

  assert(isClicked, `No enabled ${label} button in the endpoint form`)
}

/** Adds the fake ComfyUI in Settings and presses Test, which finds no pack there. */
async function openInstallPanel(context, baseUrl) {
  const { driver } = context

  await openApp(context)
  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(
    `window.__e2e.all('[role="dialog"] button').some((node) => node.innerText.includes('Add endpoint'))`,
    WAIT_MS,
    'the Add endpoint button',
  )
  await driver.evaluate(
    `window.__e2e.all('[role="dialog"] button').find((node) => node.innerText.includes('Add endpoint')).click()`,
  )
  await driver.waitFor(
    `[...document.querySelectorAll(${JSON.stringify(URL_INPUT)})].at(-1)?.value === ''`,
    WAIT_MS,
    'an empty endpoint form',
  )
  await driver.evaluate(
    `[...document.querySelectorAll(${JSON.stringify(URL_INPUT)})].at(-1).focus()`,
  )
  await driver.type(baseUrl)
  await clickInForm(driver, 'Test')
  await driver.waitFor(hasButton('Install pack'), WAIT_MS, 'the Install pack button')
}

async function withComfy(options, run) {
  const comfy = await startFakeComfy(options)

  try {
    await run(comfy)
  } finally {
    comfy.close()
  }
}

async function installs(context) {
  await withComfy({}, async (comfy) => {
    const { driver } = context

    await openInstallPanel(context, comfy.baseUrl)
    assert(comfy.tasks.length === 0, 'Test alone already asked Manager to install')
    await clickInForm(driver, 'Install pack')
    await driver.waitFor(hasText('ComfyUI 0.45.2'), WAIT_MS, 'the connected endpoint')

    const [task] = comfy.tasks

    assert(comfy.tasks.length === 1, `Manager got ${String(comfy.tasks.length)} tasks, expected 1`)
    assert(
      task.kind === 'install' && task.params.id === 'unplatform-ai-provider-node',
      `Manager got the wrong task: ${JSON.stringify(task)}`,
    )
    assert(
      /^\d+\.\d+\.\d+$/.test(task.params.version),
      `Manager got no exact version: ${String(task.params.version)}`,
    )
    assert(comfy.restarts() === 1, `ComfyUI restarted ${String(comfy.restarts())} times`)
    assert(
      !(await driver.evaluate(hasButton('Install pack'))),
      'The panel stayed after the install',
    )
  })
}

async function showsCommand(context) {
  await withComfy({ isRefusing: true }, async (comfy) => {
    const { driver, width, height } = context

    await openInstallPanel(context, comfy.baseUrl)
    await clickInForm(driver, 'Install pack')
    await driver.waitFor(hasText(COMMAND), WAIT_MS, 'the command to run')

    assert(
      await driver.evaluate(hasText('does not allow this install')),
      'The reason for the command is missing',
    )
    assert(await driver.evaluate(hasButton('Copy')), 'The command has no Copy button')
    assert(comfy.restarts() === 0, 'ComfyUI restarted after a refused install')
    await driver.evaluate(
      inForm(
        `buttons(form).find((node) => labelOf(node) === 'Copy').scrollIntoView({ block: 'center' })`,
      ),
    )
    await captureDpr2({ driver, width, height, name: 'pack-install-refused' })
  })
}

export const packInstallCases = [
  {
    name: 'settings/pack-install',
    run: installs,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'settings/pack-install-refused',
    run: showsCommand,
    needsSeed: false,
    fresh: true,
  },
]
