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

const CLEANUP_TIMEOUT_MS = 60_000
const CLEANUP_POLL_MS = 250

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function waitFor(predicate, label) {
  const deadline = Date.now() + CLEANUP_TIMEOUT_MS

  while (Date.now() < deadline) {
    if (await predicate()) {
      return
    }

    await sleep(CLEANUP_POLL_MS)
  }

  throw new Error(`Timed out waiting for ${label}`)
}

async function deleteImage(server, id) {
  return fetch(`${server.baseUrl}/api/images/${id}`, {
    method: 'DELETE',
    headers: { cookie: `upai_session=${server.token}` },
  })
}

/**
 * Deletes a record once its provider job finishes, so a running job is not a 409.
 */
async function removeRecords(server, prompt) {
  const records = await recordsFor(server, prompt)

  for (const record of records) {
    await waitFor(async () => {
      const response = await deleteImage(server, record.id)

      if (response.status === 204 || response.status === 404) {
        return true
      }

      if (response.status === 409) {
        return false
      }

      throw new Error(
        `DELETE /api/images/${record.id}: ${String(response.status)} ${await response.text()}`,
      )
    }, `image ${record.id} to finish generating`)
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

  // The click posts asynchronously. Wait for the record before settling so the
  // double submit is counted after it exists, not while both calls are in flight.
  await waitFor(async () => {
    return (await recordsFor(server, prompt)).length > 0
  }, 'the clicked image record')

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
