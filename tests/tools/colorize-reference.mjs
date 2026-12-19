// @ts-check
// Reference check for the colorize path. It rebuilds the DDColor output in
// float, the way the upstream is meant to run, and compares the app path
// against it on a portrait and a landscape fixture.
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import * as ort from 'onnxruntime-node'
import sharp from 'sharp'

import { rgbBuffer } from '../../src/server/tools/onnx/image-bytes.mjs'
import {
  colorizeFromAb,
  colorizeRgba,
  rgbaToLab,
} from '../../src/server/tools/restore/color-lab.mjs'
import {
  chromaPercentile,
  haloRatio,
  stripeRatio,
} from '../../src/server/tools/restore/color-metrics.mjs'
import { handle } from '../../src/server/tools/restore/preprocess.mjs'

const MODEL_SIDE = 512
const WHITE = { x: 95.047, y: 100, z: 108.883 }
const TARGET_MEAN = 2
const TARGET_MAX = 12
const TARGET_OVER_SHARE = 0.001
const PROOF_DIR = process.env.COLORIZE_PROOF_DIR ?? path.join(os.tmpdir(), 'colorize-proof')
const FIXTURES = [
  {
    name: 'gray-face',
    file: 'tests/fixtures/engines/gray-face.jpg',
    crop: { left: 560, top: 120, width: 420, height: 420 },
  },
  {
    name: 'gray-landscape',
    file: 'tests/fixtures/engines/gray-landscape.jpg',
    crop: { left: 760, top: 40, width: 360, height: 360 },
  },
]

function modelPath() {
  const root =
    process.env.UNPLATFORM_MODELS_DIR ?? path.join(os.homedir(), '.unplatform-ai', 'models')

  return path.join(root, 'ddcolor-tiny', 'ddcolor-tiny-fp16.onnx')
}

function srgbToLinearByte(byte) {
  const value = byte / 255

  if (value <= 0.04045) {
    return (value / 12.92) * 100
  }

  return ((value + 0.055) / 1.055) ** 2.4 * 100
}

function linearToSrgb(linear) {
  const channel = linear / 100

  if (channel <= 0.0031308) {
    return channel * 12.92 * 255
  }

  return (1.055 * channel ** (1 / 2.4) - 0.055) * 255
}

function labF(value) {
  const delta = 6 / 29

  if (value > delta ** 3) {
    return Math.cbrt(value)
  }

  return value / (3 * delta * delta) + 4 / 29
}

function inverseF(value) {
  const delta = 6 / 29

  if (value > delta) {
    return value ** 3
  }

  return 3 * delta * delta * (value - 4 / 29)
}

function xyzOf(rgb) {
  const r = srgbToLinearByte(rgb[0] ?? 0)
  const g = srgbToLinearByte(rgb[1] ?? 0)
  const b = srgbToLinearByte(rgb[2] ?? 0)

  return {
    x: r * 0.4124564 + g * 0.3575761 + b * 0.1804375,
    y: r * 0.2126729 + g * 0.7151522 + b * 0.072175,
    z: r * 0.0193339 + g * 0.119192 + b * 0.9503041,
  }
}

function rgbOf(xyz) {
  return [
    linearToSrgb(xyz.x * 3.2404542 - xyz.y * 1.5371385 - xyz.z * 0.4985314),
    linearToSrgb(-xyz.x * 0.969266 + xyz.y * 1.8760108 + xyz.z * 0.041556),
    linearToSrgb(xyz.x * 0.0556434 - xyz.y * 0.2040259 + xyz.z * 1.0572252),
  ]
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)))
}

function lightnessOf(rgb) {
  const xyz = xyzOf(rgb)
  const fy = labF(xyz.y / WHITE.y)

  return 116 * fy - 16
}

function grayOfLightness(lightness) {
  const y = WHITE.y * inverseF((lightness + 16) / 116)

  // Neutral Lab keeps X and Z on the same fy ratio as the white point.
  return rgbOf({ x: WHITE.x * (y / WHITE.y), y, z: WHITE.z * (y / WHITE.y) })
}

function resizeBilinear(src, width, height, channels, outWidth, outHeight) {
  const out = new Float32Array(outWidth * outHeight * channels)
  const scaleX = width / outWidth
  const scaleY = height / outHeight

  for (let y = 0; y < outHeight; y += 1) {
    const sourceY = Math.min(Math.max((y + 0.5) * scaleY - 0.5, 0), height - 1)
    const y0 = Math.floor(sourceY)
    const y1 = Math.min(y0 + 1, height - 1)
    const fy = sourceY - y0

    for (let x = 0; x < outWidth; x += 1) {
      const sourceX = Math.min(Math.max((x + 0.5) * scaleX - 0.5, 0), width - 1)
      const x0 = Math.floor(sourceX)
      const x1 = Math.min(x0 + 1, width - 1)
      const fx = sourceX - x0

      for (let channel = 0; channel < channels; channel += 1) {
        const top =
          (src[(y0 * width + x0) * channels + channel] ?? 0) * (1 - fx) +
          (src[(y0 * width + x1) * channels + channel] ?? 0) * fx
        const bottom =
          (src[(y1 * width + x0) * channels + channel] ?? 0) * (1 - fx) +
          (src[(y1 * width + x1) * channels + channel] ?? 0) * fx

        out[(y * outWidth + x) * channels + channel] = top * (1 - fy) + bottom * fy
      }
    }
  }

  return out
}

async function rgbOfFile(file) {
  const { data, info } = await sharp(file)
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true })

  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) }
}

async function referenceColorize(image, session) {
  const count = image.width * image.height
  const gray = new Float32Array(count * 3)
  const lightness = new Float32Array(count)

  for (let index = 0; index < count; index += 1) {
    const rgb = [
      image.data[index * 3] ?? 0,
      image.data[index * 3 + 1] ?? 0,
      image.data[index * 3 + 2] ?? 0,
    ]
    const l = lightnessOf(rgb)
    const value = grayOfLightness(l)

    lightness[index] = l
    gray[index * 3] = value[0] ?? 0
    gray[index * 3 + 1] = value[1] ?? 0
    gray[index * 3 + 2] = value[2] ?? 0
  }

  const resized = resizeBilinear(gray, image.width, image.height, 3, MODEL_SIDE, MODEL_SIDE)
  const plane = MODEL_SIDE * MODEL_SIDE
  const chw = new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      chw[channel * plane + index] = (resized[index * 3 + channel] ?? 0) / 255
    }
  }

  const inputName = session.inputNames[0]
  const outputName = session.outputNames[0]

  if (inputName === undefined || outputName === undefined) {
    throw new Error('The colorizer has no input or output')
  }

  const outputs = await session.run({
    [inputName]: new ort.Tensor('float32', chw, [1, 3, MODEL_SIDE, MODEL_SIDE]),
  })
  const first = outputs[outputName]

  if (!first) {
    throw new Error('The colorizer returned no output')
  }

  const data = first.data
  const a = new Float32Array(plane)
  const b = new Float32Array(plane)

  for (let index = 0; index < plane; index += 1) {
    a[index] = data[index] ?? 0
    b[index] = data[plane + index] ?? 0
  }

  const resizedA = resizeBilinear(a, MODEL_SIDE, MODEL_SIDE, 1, image.width, image.height)
  const resizedB = resizeBilinear(b, MODEL_SIDE, MODEL_SIDE, 1, image.width, image.height)
  const rgba = new Uint8ClampedArray(count * 4)

  for (let index = 0; index < count; index += 1) {
    const l = lightness[index] ?? 0
    const fy = (l + 16) / 116
    const fx = fy + (resizedA[index] ?? 0) / 500
    const fz = fy - (resizedB[index] ?? 0) / 200
    const rgb = rgbOf({
      x: WHITE.x * inverseF(fx),
      y: WHITE.y * inverseF(fy),
      z: WHITE.z * inverseF(fz),
    })

    rgba[index * 4] = clampByte(rgb[0] ?? 0)
    rgba[index * 4 + 1] = clampByte(rgb[1] ?? 0)
    rgba[index * 4 + 2] = clampByte(rgb[2] ?? 0)
    rgba[index * 4 + 3] = 255
  }

  const l = new Uint8ClampedArray(count)
  const ab = new Float32Array(plane * 2)

  for (let index = 0; index < count; index += 1) {
    l[index] = clampByte(((lightness[index] ?? 0) / 100) * 255)
  }

  for (let index = 0; index < plane; index += 1) {
    ab[index * 2] = a[index] ?? 0
    ab[index * 2 + 1] = b[index] ?? 0
  }

  // The reference ab is independent, but the render is the same so the diff
  // measures the model path instead of the intentional post on both sides.
  const shared = await colorizeFromAb({
    width: image.width,
    height: image.height,
    l,
    ab: { width: MODEL_SIDE, height: MODEL_SIDE, data: ab },
  })

  return {
    raw: { width: image.width, height: image.height, data: rgba },
    shared,
  }
}

function fakeCore(session) {
  return {
    async run(params) {
      const value = await params.execute([{ session, epUsed: 'reference' }])

      return { value, epUsed: 'reference' }
    },
    armIdle() {},
  }
}

async function appColorize(file, session, model) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const image = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) }
  const core = fakeCore(session)

  return colorizeRgba({ image, modelSide: MODEL_SIDE }, async (gray) => {
    const reply = await handle(core, {
      kind: 'ddcolor',
      modelPath: model,
      width: gray.width,
      height: gray.height,
      dtype: 'f32',
      data: rgbBuffer(gray),
      size: MODEL_SIDE,
    })
    const result = /** @type {{ result: { width: number, height: number, data: ArrayBuffer } }} */ (
      reply
    )

    return {
      width: result.result.width,
      height: result.result.height,
      data: new Float32Array(result.result.data),
    }
  })
}

function diffOf(app, reference) {
  let sum = 0
  let over = 0

  for (let index = 0; index < app.width * app.height; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const delta = Math.abs(
        (app.data[index * 4 + channel] ?? 0) - (reference.data[index * 4 + channel] ?? 0),
      )

      sum += delta
    }

    const red = Math.abs((app.data[index * 4] ?? 0) - (reference.data[index * 4] ?? 0))
    const green = Math.abs((app.data[index * 4 + 1] ?? 0) - (reference.data[index * 4 + 1] ?? 0))
    const blue = Math.abs((app.data[index * 4 + 2] ?? 0) - (reference.data[index * 4 + 2] ?? 0))

    if (Math.max(red, green, blue) > TARGET_MAX) {
      over += 1
    }
  }

  return {
    mean: sum / (app.width * app.height * 3),
    overShare: over / (app.width * app.height),
  }
}

function planesOf(image) {
  const lab = rgbaToLab(image)
  const count = image.width * image.height
  const a = new Float32Array(count)
  const b = new Float32Array(count)

  for (let index = 0; index < count; index += 1) {
    a[index] = lab.data[index * 3 + 1] ?? 128
    b[index] = lab.data[index * 3 + 2] ?? 128
  }

  return { a, b }
}

function stripeOf(image) {
  const planes = planesOf(image)

  return {
    a: stripeRatio(planes.a, image.width, image.height),
    b: stripeRatio(planes.b, image.width, image.height),
  }
}

async function pngOf(image) {
  return sharp(Buffer.from(image.data.buffer), {
    raw: { width: image.width, height: image.height, channels: 4 },
  })
    .png()
    .toBuffer()
}

async function writeProof(name, image, crop) {
  const buffer = await pngOf(image)
  const file = path.join(PROOF_DIR, `${name}.png`)
  const cropFile = path.join(PROOF_DIR, `${name}-400.png`)

  await fs.writeFile(file, buffer)
  await sharp(buffer)
    .extract(crop)
    .resize(crop.width * 4, crop.height * 4, { kernel: 'nearest' })
    .png()
    .toFile(cropFile)

  return { file, cropFile }
}

async function main() {
  const model = modelPath()
  await fs.mkdir(PROOF_DIR, { recursive: true })
  const session = await ort.InferenceSession.create(model)
  let isPass = true

  for (const fixture of FIXTURES) {
    const image = await rgbOfFile(fixture.file)
    const reference = await referenceColorize(image, session)
    const app = await appColorize(fixture.file, session, model)
    const diff = diffOf(app, reference.shared)
    const rawDiff = diffOf(app, reference.raw)
    const appStripe = stripeOf(app)
    const refStripe = stripeOf(reference.raw)
    const appLab = rgbaToLab(app)
    const refLab = rgbaToLab(reference.raw)
    const appHalo = haloRatio(appLab)
    const refHalo = haloRatio(refLab)
    const appP99 = chromaPercentile(appLab, 0.99)
    const refP99 = chromaPercentile(refLab, 0.99)
    const appProof = await writeProof(`${fixture.name}-app`, app, fixture.crop)
    const refProof = await writeProof(`${fixture.name}-reference`, reference.raw, fixture.crop)
    const isDiff = diff.mean <= TARGET_MEAN && diff.overShare <= TARGET_OVER_SHARE
    const isStripe = appStripe.a <= 1.5 && appStripe.b <= 1.5
    const isQuality = appHalo <= refHalo * 0.99 && appP99 <= refP99 * 0.99

    isPass = isPass && isDiff && isStripe && isQuality

    console.log(`${fixture.name} ${image.width}x${image.height}`)
    console.log(
      `  app vs reference mean ${diff.mean.toFixed(2)} over${TARGET_MAX} ${(diff.overShare * 100).toFixed(3)}%`,
    )
    console.log(
      `  app vs raw bilinear mean ${rawDiff.mean.toFixed(2)} over${TARGET_MAX} ${(rawDiff.overShare * 100).toFixed(3)}%`,
    )
    console.log(
      `  stripe app a ${appStripe.a.toFixed(2)} b ${appStripe.b.toFixed(2)} reference a ${refStripe.a.toFixed(2)} b ${refStripe.b.toFixed(2)}`,
    )
    console.log(
      `  halo app ${appHalo.toFixed(3)} reference ${refHalo.toFixed(3)} p99 app ${appP99.toFixed(1)} reference ${refP99.toFixed(1)} quality ${isQuality ? 'pass' : 'fail'}`,
    )
    console.log(`  proof ${appProof.file} ${appProof.cropFile}`)
    console.log(`  reference proof ${refProof.file} ${refProof.cropFile}`)
  }

  console.log(`reference check ${isPass ? 'pass' : 'fail'}`)

  return isPass ? 0 : 1
}

main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((error) => {
    console.error(error)

    process.exitCode = 1
  })
