import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import sharp from 'sharp'

import { faceArtifactCheck } from '../../../scripts/lib/engine-faces.mjs'
import { TEMP_BASE } from '../lib/cdp.mjs'
import { installBuiltinModel } from '../lib/server.mjs'

const WAIT_MS = 90_000
const SCREENSHOT = path.join(TEMP_BASE, 'r29-tools-c.png')
const FIXTURE = fileURLToPath(new URL('../../fixtures/engines/face-16x9.jpg', import.meta.url))

function headers(server) {
  return { cookie: `upai_session=${server.token}`, 'content-type': 'application/json' }
}

async function uploadFixture(server) {
  const bytes = await fs.readFile(FIXTURE)
  const form = new FormData()

  form.append('file', new Blob([bytes], { type: 'image/jpeg' }), 'face-16x9.jpg')

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload failed: ${String(response.status)}`)
  }

  const [upload] = await response.json()

  return upload.id
}

async function waitForTool(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed') {
      throw new Error(`Faces failed: ${String(record.message)}`)
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 500)
    })
  }

  throw new Error('The faces run never finished')
}

async function decodeRgba(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) }
}

function facePatch(image) {
  const size = 96
  const x = Math.max(0, Math.floor(image.width / 2 - size / 2))
  const y = Math.max(0, Math.floor(image.height / 3 - size / 2))

  return { x, y, size }
}

/**
 * Runs Faces on the real face fixture and checks the face is opaque and free
 * of the resampling grid, then writes a DPR 2 crop.
 */
async function facesResampleCase(context) {
  const { server } = context
  await installBuiltinModel(server, 'yunet')
  await installBuiltinModel(server, 'gfpgan-1-4')

  const uploadId = await uploadFixture(server)
  const response = await fetch(`${server.baseUrl}/api/tools`, {
    method: 'POST',
    headers: headers(server),
    body: JSON.stringify({
      role: 'restore',
      engine: 'builtin',
      source: { uploadId },
      fromVersionId: null,
      inputs: { kind: 'faces' },
      destination: 'new-item',
    }),
  })

  if (response.status !== 201) {
    throw new Error(`Faces was not accepted: ${String(response.status)}`)
  }

  const created = await response.json()
  const run = await waitForTool(server, created.id)
  const [output] = run.outputs ?? []

  if (output === undefined) {
    throw new Error('The faces run wrote no output')
  }

  const outputPath = path.join(server.storageRoot, output.file)
  const source = await decodeRgba(FIXTURE)
  const restored = await decodeRgba(outputPath)
  const region = facePatch(restored)
  const artifact = faceArtifactCheck(region, source, restored)

  let minAlpha = 255

  for (let index = 3; index < restored.data.length; index += 4) {
    minAlpha = Math.min(minAlpha, restored.data[index] ?? 255)
  }

  console.log(`faces artifact ${artifact.detail} alpha ${String(minAlpha)}`)

  if (!artifact.pass) {
    throw new Error(`Periodic face artifact: ${artifact.detail}`)
  }

  if (minAlpha !== 255 || output.hasAlpha === true) {
    throw new Error(`The faces output is not opaque: alpha ${String(minAlpha)}`)
  }

  await sharp(outputPath)
    .extract({ left: region.x, top: region.y, width: region.size, height: region.size })
    .resize(region.size * 8, region.size * 8, { kernel: 'nearest' })
    .png()
    .toFile(SCREENSHOT)
}

export const widths = [1440, 2560]

export const globs = ['src/server/tools/restore/**', 'scripts/lib/engine-faces.mjs']

export const facesResampleCases = [
  {
    name: 'tools/faces-resample',
    run: facesResampleCase,
  },
]
