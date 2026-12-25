// Runs one real edit per video Edit model through the running app and prints what came back.
// Every run costs money, so it shows the price and asks before each one.
//
//   EDIT_UNCHECKED=1 pnpm dev
//   node scripts/check-video-edit.mjs <clip.mp4> [model]
//
// It asks for the session link from the dev log, so the link stays out of the shell history.
// The clip has to be at least 4 s, 16:9 and 720p or larger. Shorter cuts stay in memory.
import { execFile } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { promisify } from 'node:util'

const run = promisify(execFile)

const POLL_MS = 3000
const MAX_CLIP_BYTES = 64 * 1024 * 1024
const MAX_WAIT_MS = 20 * 60_000
const MAX_MISSED_POLLS = 10
const FINAL_STATUSES = ['completed', 'failed', 'expired', 'cancelled']
const PROMPT = 'Make it night, with warm light in the windows. Keep everything else the same.'

const MODELS = [
  { presetId: 'flux-video-edit', seconds: 3, resolution: '720p' },
  { presetId: 'gemini-omni-1.2-flash', seconds: 3, resolution: '720p' },
  { presetId: 'happywan', seconds: 3, resolution: '480p' },
  { presetId: 'muse-video-2', seconds: 4, resolution: '720p' },
  { presetId: 'aleph-2', seconds: 2, resolution: '1080p' },
]

const [clip, only] = process.argv.slice(2)

if (clip === undefined || clip.startsWith('http')) {
  console.error('Usage: node scripts/check-video-edit.mjs <clip.mp4> [model]')
  process.exit(1)
}

const ffmpeg = process.env.FFMPEG_PATH ?? 'ffmpeg'
const ask = createInterface({ input: process.stdin, output: process.stdout })
const link = await ask.question('Session link from the dev log: ')
const base = new URL(link.trim())
const token = new URLSearchParams(base.hash.slice(1)).get('t')

if (base.hostname !== '127.0.0.1' && base.hostname !== 'localhost') {
  console.error('The session link has to point at this computer')
  process.exit(1)
}

/** The app answered and said no, so nothing was sent. */
class RefusedError extends Error {}

async function call(route, options = {}) {
  const response = await fetch(new URL(route, base.origin), {
    ...options,
    headers: { ...options.headers, cookie: `upai_session=${token}`, origin: base.origin },
  })

  const body = await response.json().catch(() => {
    return {}
  })

  if (!response.ok) {
    throw new RefusedError(body.error ?? `${route} answered ${response.status}`)
  }

  return body
}

function post(route, body) {
  return call(route, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function uploadCut(seconds) {
  const { stdout } = await run(
    ffmpeg,
    [
      ...['-nostdin', '-loglevel', 'error', '-i', clip, '-t', String(seconds)],
      ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-c:a', 'aac'],
      // Sound that ends a little earlier keeps the clip at whole seconds, which some models bill.
      ...['-af', `atrim=end=${seconds - 0.1}`],
      ...['-movflags', 'frag_keyframe+delay_moov+default_base_moof', '-f', 'mp4', 'pipe:1'],
    ],
    { encoding: 'buffer', maxBuffer: MAX_CLIP_BYTES },
  )

  const form = new FormData()

  form.append('file', new Blob([stdout], { type: 'video/mp4' }), `clip-${seconds}s.mp4`)
  const [upload] = await call('/api/uploads', { method: 'POST', body: form })

  return upload
}

function settingsFor(model, upload) {
  return {
    presetId: model.presetId,
    tab: 'edit',
    audio: true,
    duration: model.seconds,
    aspectRatio: 'auto',
    resolution: model.resolution,
    quality: null,
    frames: { start: null, end: null },
    references: [],
    editSource: upload.id,
  }
}

let missedPolls = 0

/** Reads one run. A short hiccup of the app is no reason to lose track of a paid run. */
async function poll(id) {
  try {
    const { items } = await call(`/api/generations?ids=${id}`)

    missedPolls = 0

    return items[0]
  } catch (error) {
    missedPolls += 1

    if (missedPolls >= MAX_MISSED_POLLS) {
      throw new Error(`The app stopped answering. ${error.message}`)
    }

    return undefined
  }
}

async function finished(id) {
  const deadline = Date.now() + MAX_WAIT_MS

  missedPolls = 0

  while (Date.now() < deadline) {
    const record = await poll(id)

    if (record !== undefined && FINAL_STATUSES.includes(record.status)) {
      return record
    }

    await new Promise((resolve) => {
      setTimeout(resolve, POLL_MS)
    })
  }

  throw new Error('No result after 20 minutes. The run may still finish in History.')
}

function usd(value) {
  if (typeof value !== 'number') {
    return 'unknown'
  }

  return `$${value.toFixed(3)}`
}

function report({ model, upload, record }) {
  const { output, cost } = record

  if (record.status !== 'completed') {
    return `${model.presetId}: ${record.status}. ${record.error ?? ''}`
  }

  return [
    `${model.presetId}: accepted`,
    `  clip    ${upload.width}x${upload.height}, ${upload.durationSec} s`,
    `  result  ${output.width}x${output.height}, ${output.durationSec} s`,
    `  price   ${usd(cost.estimatedUsd)} expected, ${usd(cost.actualUsd)} billed`,
    '  now open it in History and check the picture and the sound',
  ].join('\n')
}

async function check(model) {
  const upload = await uploadCut(model.seconds)
  const settings = settingsFor(model, upload)
  const price = await post('/api/generations/estimate', settings)

  const answer = await ask.question(
    `\n${model.presetId}, ${model.seconds} s, about ${usd(price.estimatedUsd)}. Run it? [y/N] `,
  )

  if (answer.trim().toLowerCase() !== 'y') {
    return `${model.presetId}: skipped`
  }

  let runId = 'unknown'

  try {
    const created = await post('/api/generations', { ...settings, prompt: PROMPT, seed: null })

    runId = created.id
    console.log('Running. This can take a few minutes.')

    return report({ model, upload, record: await finished(runId) })
  } catch (error) {
    if (error instanceof RefusedError) {
      return `${model.presetId}: not run. ${error.message}`
    }

    return [
      `${model.presetId}: SENT, result unknown. It may be charged, so do not run it again yet.`,
      `  run     ${runId}`,
      `  why     ${error.message}`,
      '  look for it in History and in your OpenRouter activity',
    ].join('\n')
  }
}

const lines = []

const models = MODELS.filter((model) => {
  return only === undefined || model.presetId === only
})

for (const model of models) {
  const line = await check(model).catch((error) => {
    return `${model.presetId}: not run. ${error.message}`
  })

  console.log(line)
  lines.push(line)
}

ask.close()
console.log(`\nSummary\n${lines.join('\n')}`)
