import { gotoTab, openApp, resetLocal, setView, waitForToastsToClear } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/options/AudioChip.tsx',
  'src/features/history/details/DetailsSettings.tsx',
]

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function selectVideoModel(driver, id) {
  await driver.waitFor(
    `window.__e2e.exists('[data-demo-model-trigger="video"]')`,
    WAIT_MS,
    'the video model chip',
  )
  await driver.click('[data-demo-model-trigger="video"]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the video model picker',
  )
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]') !== null`,
    WAIT_MS,
    `${id} model row`,
  )
  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]')
    if (row === null) return false
    row.click()
    return true
  })()`)

  assert(clicked, `could not select ${id}`)
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${id} picker to close`,
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-prompt-chip="audio"]')`,
    WAIT_MS,
    'the prompt audio chip',
  )
}

async function readPromptAudioChip(driver) {
  return driver.evaluate(`(() => {
    const chip = document.querySelector('[data-prompt-chip="audio"]')
    if (chip === null) return null
    const icon = chip.querySelector('svg')
    return {
      tag: chip.tagName.toLowerCase(),
      text: chip.innerText.trim(),
      label: chip.getAttribute('aria-label'),
      pressed: chip.getAttribute('aria-pressed'),
      disabled: chip.disabled === true,
      icon: icon === null ? '' : icon.getAttribute('class') ?? '',
    }
  })()`)
}

function assertPromptChip(chip, expected, label) {
  assert(chip !== null, `${label}: audio chip missing`)

  for (const key of Object.keys(expected)) {
    if (key === 'icon') {
      assert(
        chip.icon.includes(expected.icon),
        `${label}: audio chip icon was ${JSON.stringify(chip.icon)}`,
      )
      continue
    }

    assert(
      chip[key] === expected[key],
      `${label}: audio chip ${key} was ${JSON.stringify(chip[key])}`,
    )
  }
}

async function capturePromptProof(context, driver, name) {
  const { width, height } = context

  await waitForToastsToClear(driver)
  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `DPR 2 for ${name}`)
  const rect = await driver.evaluate(`(() => {
    const card = document.querySelector('[data-prompt-card]')
    if (card === null) return null
    const box = card.getBoundingClientRect()
    return {
      x: Math.max(0, box.left - 8),
      y: Math.max(0, box.top - 8),
      width: box.width + 16,
      height: box.height + 16,
    }
  })()`)

  assert(rect !== null, `${name}: prompt card missing`)
  const shot = await driver.captureScreenshot(`${name}-${String(width)}`, rect)
  console.log(`# proof ${shot}`)
  await driver.setViewport(width, height, 1)
  await driver.waitFor('window.devicePixelRatio === 1', 10_000, `DPR 1 for ${name}`)
}

async function pressActivate(driver) {
  const key = {
    key: ' ',
    code: 'Space',
    text: ' ',
    unmodifiedText: ' ',
    windowsVirtualKeyCode: 32,
    nativeVirtualKeyCode: 32,
  }

  await driver.send('Input.dispatchKeyEvent', { ...key, type: 'keyDown' })
  await driver.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' })
}

async function openDetails(context, id) {
  const { driver } = context

  await driver.waitFor(`window.__e2e.exists('#history-item-${id}')`, WAIT_MS, 'the video tile')
  await driver.click(`#history-item-${id} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the details dialog')
}

async function closeDetails(driver) {
  await driver.clickLabel('Close')
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the details dialog to close',
  )
}

async function readDetailsAudio(driver) {
  return driver.evaluate(`(() => {
    const badges = [...document.querySelectorAll('[role="dialog"] [data-details-settings] > span')]
    const badge = badges.find((node) => node.innerText.trim().startsWith('Audio'))
    if (badge === undefined) return null
    const icon = badge.querySelector('svg')
    return {
      text: badge.innerText.trim(),
      icon: icon === null ? '' : icon.getAttribute('class') ?? '',
    }
  })()`)
}

async function assertDetailsAudio(context, id, expected, label) {
  const { driver } = context

  await openDetails(context, id)
  const badge = await readDetailsAudio(driver)

  assert(badge !== null, `${label}: details audio badge missing`)
  assert(
    badge.text === expected.text,
    `${label}: details audio badge text was ${JSON.stringify(badge.text)}`,
  )
  assert(
    badge.icon.includes(expected.icon),
    `${label}: details audio badge icon was ${JSON.stringify(badge.icon)}`,
  )
  await closeDetails(driver)
}

async function checkPromptChips(context) {
  const { driver } = context

  await selectVideoModel(driver, 'seedance-2.6')

  const initial = await readPromptAudioChip(driver)

  assertPromptChip(
    initial,
    {
      tag: 'button',
      text: 'On',
      label: 'Audio on',
      pressed: 'true',
      disabled: false,
      icon: 'lucide-volume-2',
    },
    'toggle on',
  )
  await capturePromptProof(context, driver, 'audio-chip-prompt-on')

  const focused = await driver.evaluate(`(() => {
    const chip = document.querySelector('[data-prompt-chip="audio"]')
    if (chip === null) return false
    chip.focus()
    return document.activeElement === chip
  })()`)

  assert(focused, 'the toggle audio chip should take keyboard focus')
  await pressActivate(driver)
  await driver.waitFor(
    `document.querySelector('[data-prompt-chip="audio"]')?.getAttribute('aria-pressed') === 'false'`,
    WAIT_MS,
    'the keyboard audio toggle off',
  )
  assertPromptChip(
    await readPromptAudioChip(driver),
    {
      tag: 'button',
      text: 'Off',
      label: 'Audio off',
      pressed: 'false',
      disabled: false,
      icon: 'lucide-volume-x',
    },
    'toggle off',
  )
  await capturePromptProof(context, driver, 'audio-chip-prompt-off')

  await driver.click('[data-prompt-chip="audio"]')
  await driver.waitFor(
    `document.querySelector('[data-prompt-chip="audio"]')?.getAttribute('aria-pressed') === 'true'`,
    WAIT_MS,
    'the pointer audio toggle on',
  )
  assertPromptChip(
    await readPromptAudioChip(driver),
    {
      tag: 'button',
      text: 'On',
      label: 'Audio on',
      pressed: 'true',
      disabled: false,
      icon: 'lucide-volume-2',
    },
    'toggle on again',
  )

  await selectVideoModel(driver, 'muse-video-2')

  const fixed = await readPromptAudioChip(driver)

  assertPromptChip(
    fixed,
    {
      tag: 'button',
      text: 'On',
      label: 'Audio on',
      pressed: 'true',
      disabled: true,
      icon: 'lucide-volume-2',
    },
    'fixed on',
  )

  const fixedFocus = await driver.evaluate(`(() => {
    const chip = document.querySelector('[data-prompt-chip="audio"]')
    if (chip === null) return null
    chip.focus()
    chip.click()
    return document.activeElement === chip
  })()`)

  assert(fixedFocus === false, 'the fixed on audio chip should not take focus')
  assertPromptChip(
    await readPromptAudioChip(driver),
    {
      tag: 'button',
      text: 'On',
      label: 'Audio on',
      pressed: 'true',
      disabled: true,
      icon: 'lucide-volume-2',
    },
    'fixed on after click',
  )

  await selectVideoModel(driver, 'minimax-h3-max')

  const unsupported = await readPromptAudioChip(driver)

  assertPromptChip(
    unsupported,
    {
      tag: 'span',
      text: 'Off',
      label: 'Audio off',
      pressed: 'false',
      disabled: false,
      icon: 'lucide-volume-x',
    },
    'unsupported',
  )

  const unsupportedState = await driver.evaluate(`(() => {
    const chip = document.querySelector('[data-prompt-chip="audio"]')
    if (chip === null) return null
    chip.focus()
    chip.click()
    return {
      focused: document.activeElement === chip,
      isButton: chip.tagName === 'BUTTON',
    }
  })()`)

  assert(unsupportedState !== null, 'the unsupported audio chip disappeared')
  assert(!unsupportedState.focused, 'the unsupported audio chip should not take focus')
  assert(!unsupportedState.isButton, 'the unsupported audio chip should not be a button')
  assertPromptChip(
    await readPromptAudioChip(driver),
    {
      tag: 'span',
      text: 'Off',
      label: 'Audio off',
      pressed: 'false',
      disabled: false,
      icon: 'lucide-volume-x',
    },
    'unsupported after click',
  )
}

async function runCase(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const onRecord = await seedVideo(server, `e2e audio chip on ${stamp}`, {
    resolution: '480p',
    audio: true,
  })
  const offRecord = await seedVideo(server, `e2e audio chip off ${stamp}`, {
    resolution: '480p',
    audio: false,
  })

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView])
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')

    await assertDetailsAudio(
      context,
      onRecord.id,
      { text: 'Audio on', icon: 'lucide-volume-2' },
      'details on',
    )
    await assertDetailsAudio(
      context,
      offRecord.id,
      { text: 'Audio off', icon: 'lucide-volume-x' },
      'details off',
    )

    await checkPromptChips(context)
  } finally {
    await server.api(`/api/videos/${onRecord.id}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/videos/${offRecord.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const audioChipCases = [
  {
    name: 'options/audio-chip',
    run: runCase,
    needsSeed: false,
    fresh: true,
  },
]
