import { gotoTab, openApp, setPrompt } from '../lib/dom.mjs'
import { settleGenerations } from '../lib/server.mjs'

const IMAGE_PRESET_ID = 'gemini-3.1-flash-image'

function imageBody(prompt) {
  return {
    presetId: IMAGE_PRESET_ID,
    prompt,
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
  }
}

async function postImage(server, prompt, key) {
  return fetch(`${server.baseUrl}/api/images`, {
    method: 'POST',
    headers: {
      cookie: `upai_session=${server.token}`,
      'content-type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify(imageBody(prompt)),
  })
}

async function recordsFor(server, prompt) {
  const result = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)

  return result.items.filter((record) => {
    return record.input.prompt === prompt
  })
}

async function removeRecords(server, prompt) {
  const records = await recordsFor(server, prompt)

  for (const record of records) {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' })
  }
}

/**
 * A repeat key must not create a second paid image.
 */
async function idempotentSubmit({ server }) {
  const prompt = `e2e idempotent ${String(Date.now())}`
  const key = `e2e-${crypto.randomUUID()}`

  const first = await postImage(server, prompt, key)

  if (first.status !== 201) {
    throw new Error(`The first submit answered ${String(first.status)}`)
  }

  try {
    const second = await postImage(server, prompt, key)

    if (second.status !== 409) {
      throw new Error(`The repeat key answered ${String(second.status)}, expected 409`)
    }

    const records = await recordsFor(server, prompt)

    if (records.length !== 1) {
      throw new Error(`The repeat key created ${String(records.length)} records`)
    }
  } finally {
    await removeRecords(server, prompt)
  }
}

/**
 * Two clicks in one turn still create one paid job.
 */
async function oneJobPerClick(context) {
  const { driver, server } = context
  const prompt = `e2e double click ${String(Date.now())}`

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, prompt)

  await driver.waitFor(
    `(() => {
      const button = window.__e2e.all('button').find((candidate) => {
        return /^GENERATE/i.test(candidate.innerText.trim()) && !candidate.disabled
      })
      if (button === undefined) return false
      button.click()
      button.click()
      return true
    })()`,
    60_000,
    'two clicks on an enabled Generate button',
  )

  await settleGenerations(server)

  try {
    const records = await recordsFor(server, prompt)

    if (records.length !== 1) {
      throw new Error(`A double click created ${String(records.length)} records`)
    }
  } finally {
    await removeRecords(server, prompt)
  }
}

export const widths = [1440]

export const globs = [
  'src/app/api/images/**',
  'src/server/services/idempotency.ts',
  'src/features/image-generator/**',
]

export const paidJobCases = [
  {
    name: 'paid-job/idempotent-submit',
    run: idempotentSubmit,
    needsSeed: false,
  },
  {
    name: 'paid-job/one-job-per-click',
    run: oneJobPerClick,
    needsSeed: false,
  },
]
