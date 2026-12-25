import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'

import sharp from 'sharp'

/**
 * Stands in for the Python engine. It speaks the same messages on stdin and stdout, notes each
 * one in `mlx-messages.jsonl` of the storage folder, and draws one flat color.
 * `[hold]` in the prompt waits for the `mlx-go` file after the second step, `[fail]` ends in an error.
 */

const STEP_MS = 30
const HOLD_POLL_MS = 50
const HOLD_STEP = 2
const DEFAULT_STEPS = 4
const COLOR = { r: 200, g: 60, b: 40 }

const engineDir = process.cwd()
const storageRoot = path.resolve(engineDir, '../../..')
const messagesFile = path.join(storageRoot, 'mlx-messages.jsonl')
const goFile = path.join(storageRoot, 'mlx-go')

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

function drawVideo(message) {
  const { width, height, seconds, output } = message
  const size = `${String(width)}x${String(height)}`
  const source = `color=c=0xc83c28:s=${size}:d=${String(seconds)}:r=24`

  const made = spawnSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', source, '-pix_fmt', 'yuv420p', output],
    { encoding: 'utf8' },
  )

  if (made.status !== 0) {
    throw new Error(`ffmpeg failed: ${made.stderr}`)
  }
}

async function draw(message) {
  const { width, height, output, seconds } = message

  if (seconds !== null) {
    drawVideo(message)

    return
  }

  await sharp({ create: { width, height, channels: 3, background: COLOR } })
    .png()
    .toFile(output)
}

async function generate(message) {
  const { id, prompt } = message
  const total = message.steps ?? DEFAULT_STEPS

  for (let step = 1; step <= total; step += 1) {
    send({ type: 'progress', id, step, total })
    await sleep(STEP_MS)

    while (step === HOLD_STEP && prompt.includes('[hold]') && !fs.existsSync(goFile)) {
      await sleep(HOLD_POLL_MS)
    }
  }

  if (prompt.includes('[fail]')) {
    send({ type: 'error', id, message: 'The stand-in engine was told to fail' })

    return
  }

  await draw(message)
  send({ type: 'done', id, peakBytes: 1 })
}

if (process.argv.includes('check')) {
  send({ type: 'checked' })
} else {
  send({ type: 'ready' })

  for await (const line of createInterface({ input: process.stdin })) {
    const message = JSON.parse(line)

    fs.appendFileSync(messagesFile, `${line}\n`)

    if (message.type === 'load') {
      send({ type: 'loaded' })
    } else {
      await generate(message)
    }
  }
}
