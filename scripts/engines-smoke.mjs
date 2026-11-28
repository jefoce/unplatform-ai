// @ts-check
import { execFile, fork } from 'node:child_process'
import { constants as fsConstants } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { promisify } from 'node:util'

import { createJiti } from 'jiti'
import { isNil, isString } from 'lodash-es'
import sharp from 'sharp'

const runFile = promisify(execFile)
const ONCE = process.argv.includes('--once')
const VERBOSE = process.argv.includes('--verbose')
const CANCEL = process.argv.includes('--cancel')
const BUILT_INDEX = process.argv.indexOf('--built')
const BUILT_READY_TIMEOUT_MS = 60_000

// Keep the fixture decode out of the measured model memory.
sharp.cache(false)

const ROOT = new URL('..', import.meta.url).pathname
const FIXTURES = path.join(ROOT, 'tests/fixtures/engines')
const PHOTO = path.join(FIXTURES, 'photo.jpg')
const GRAY = path.join(FIXTURES, 'gray.jpg')
const CLIP = path.join(FIXTURES, 'clip.mp4')
const SEGMENT_IMAGE = path.join(ROOT, 'tests/fixtures/sam2/segment-1360x768.png')
const SEGMENT_MASK = path.join(ROOT, 'tests/fixtures/sam2/segment-1360x768-mask.png')
const FFMPEG = process.env.UNPLATFORM_FFMPEG?.trim() || process.env.FFMPEG_PATH?.trim() || ''
const OUT_ROOT =
  process.env.UNPLATFORM_ENGINES_OUT?.trim() ??
  path.join(process.env.TMPDIR ?? os.tmpdir(), 'unplatform-engines-smoke')

if (BUILT_INDEX !== -1) {
  const target = process.argv[BUILT_INDEX + 1]

  if (!isString(target) || target.length === 0) {
    console.error('Usage: node scripts/engines-smoke.mjs --built <dir>')
    process.exit(2)
  }

  const failures = await runBuiltSmoke(path.resolve(target))
  const exitCode = failures > 0 ? 1 : 0

  await flushOutput()
  process.exit(exitCode)
}

/**
 * Spawns every engine entry from a built server and waits for its ready handshake.
 * Returns the number of entries that failed.
 */
async function runBuiltSmoke(dir) {
  const entries = await builtEngineEntries(dir)

  if (entries.length === 0) {
    console.error(`[engines-smoke] no engine entries under ${dir}`)

    return 1
  }

  const rows = []
  let failures = 0

  for (const entry of entries) {
    const result = await probeEngine(entry.file, dir)
    const status = result.ok ? 'ready' : 'failed'

    rows.push({ entry: entry.tool, status, ms: result.ms })

    if (result.ok) {
      continue
    }

    failures += 1
    console.error(`\n[engines-smoke] ${entry.tool} failed`)
    console.error(result.stderr.trim() || '(no stderr)')
  }

  console.table(rows)
  console.log(
    `\n[engines-smoke] ${rows.length - failures}/${rows.length} engine entries reached ready`,
  )

  return failures
}

/**
 * Engine entries in a built server. The stable engines dir wins.
 * Older runtimes only have the hashed Next assets.
 */
async function builtEngineEntries(dir) {
  const stable = await engineEntriesUnder(path.join(dir, 'engines'))

  if (stable.length > 0) {
    return stable
  }

  const assets = path.join(dir, '.next/server/assets')
  const names = await fs.readdir(assets).catch(() => {
    return []
  })

  return names
    .filter((name) => {
      return name.startsWith('session-worker.') && name.endsWith('.mjs')
    })
    .sort()
    .map((name) => {
      return { tool: name, file: path.join(assets, name) }
    })
}

async function engineEntriesUnder(engines) {
  const tools = await fs.readdir(engines, { withFileTypes: true }).catch(() => {
    return []
  })
  const entries = []

  for (const tool of tools) {
    if (!tool.isDirectory()) {
      continue
    }

    const file = path.join(engines, tool.name, 'session-worker.mjs')
    const exists = await fs.access(file).then(
      () => {
        return true
      },
      () => {
        return false
      },
    )

    if (exists) {
      entries.push({ tool: tool.name, file })
    }
  }

  return entries.sort((left, right) => {
    return left.tool.localeCompare(right.tool)
  })
}

function probeEngine(file, cwd) {
  return new Promise((resolve) => {
    const started = performance.now()
    const child = fork(file, [], { serialization: 'advanced', silent: true, cwd })
    let stderr = ''
    let settled = false
    let timer = null

    function finish(ok) {
      if (settled) {
        return
      }

      settled = true

      if (!isNil(timer)) {
        clearTimeout(timer)
      }

      child.kill('SIGKILL')
      resolve({ ok, ms: Math.round(performance.now() - started), stderr })
    }

    child.stderr?.setEncoding('utf8')

    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 80_000) {
        stderr += chunk
      }
    })

    child.stdout?.resume()

    child.on('message', (message) => {
      if (message && message.type === 'ready') {
        finish(true)
      }
    })

    child.on('error', (error) => {
      stderr += `\n${error.message}`
      finish(false)
    })

    child.on('exit', () => {
      finish(false)
    })

    timer = setTimeout(() => {
      finish(false)
    }, BUILT_READY_TIMEOUT_MS)
  })
}

async function flushOutput() {
  await new Promise((resolve) => {
    process.stdout.write('', () => {
      resolve()
    })
  })
  await new Promise((resolve) => {
    process.stderr.write('', () => {
      resolve()
    })
  })
}

const jiti = createJiti(import.meta.url, {
  alias: {
    '@': path.join(ROOT, 'src'),
    'server-only': path.join(ROOT, 'tests/stubs/empty.ts'),
  },
})

async function load(relative) {
  return jiti.import(path.join(ROOT, relative))
}

const manifest = await load('src/server/models/manifest.ts')
const store = await load('src/server/models/store.ts')
const modelTypes = await load('src/core/models/model-types.ts')
const upscale = await load('src/server/tools/upscale/engine.ts')
const upscaleSession = await load('src/server/tools/upscale/realesr.ts')
const matting = await load('src/server/tools/matting/engine.ts')
const mattingSession = await load('src/server/tools/matting/session.ts')
const segment = await load('src/server/tools/segment/sam2.ts')
const cleanUp = await load('src/server/tools/clean-up/engine.ts')
const cleanUpSession = await load('src/server/tools/clean-up/session.ts')
const restoreSession = await load('src/server/tools/restore/session.ts')
const restoreModels = await load('src/server/tools/restore/models.ts')
const restoreFacesModule = await load('src/server/tools/restore/faces.ts')
const restoreDenoiseModule = await load('src/server/tools/restore/denoise.ts')
const restoreColorizeModule = await load('src/server/tools/restore/colorize.ts')
const restoreImageModule = await load('src/server/tools/restore/image.ts')
const depthModule = await load('src/server/tools/blur-background/depth.ts')
const blurEngine = await load('src/server/tools/blur-background/engine.ts')
const blurSession = await load('src/server/tools/blur-background/session.ts')
const blurSubject = await load('src/server/tools/blur-background/subject.ts')
const smoothFramesModule = await load('src/server/tools/smooth-motion/smooth-frames.ts')
const smoothSession = await load('src/server/tools/smooth-motion/session.ts')
const smoothModels = await load('src/server/tools/smooth-motion/models.ts')
const poolModule = await load('src/server/tools/onnx/model-pool.ts')
const toolTypes = await load('src/core/tools/tool-types.ts')

const MB = 1024 * 1024

function fileBytes(buffer) {
  return Buffer.isBuffer(buffer) ? buffer.length : 0
}

async function writeOutput(name, data) {
  const target = path.join(OUT_ROOT, name)

  await fs.writeFile(target, data)

  return target
}

async function outputImage(name, data) {
  const target = path.join(OUT_ROOT, name)

  await sharp(data).toFile(target)

  return target
}

async function pngOfRaw(data, width, height, channels) {
  return sharp(Buffer.from(data), { raw: { width, height, channels } }).png().toBuffer()
}

function childRssMb() {
  return poolModule.modelPool.stats().childRssMb
}

/**
 * Gives IPC copies time to free and runs the collector when --expose-gc is on.
 * macOS can keep the freed pages in its malloc cache, so this cannot force RSS down.
 */
async function settle() {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (typeof globalThis.gc === 'function') {
      globalThis.gc()
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 250)
    })
  }
}

async function peakRss(run) {
  let peak = process.memoryUsage().rss
  let peakChildren = childRssMb()
  const timer = setInterval(() => {
    peak = Math.max(peak, process.memoryUsage().rss)
    peakChildren = Math.max(peakChildren, childRssMb())
  }, 50)

  timer.unref()

  const start = performance.now()

  try {
    const value = await run()

    peak = Math.max(peak, process.memoryUsage().rss)
    peakChildren = Math.max(peakChildren, childRssMb())

    return { value, ms: performance.now() - start, peak, peakChildren }
  } finally {
    clearInterval(timer)
  }
}

async function measure(run) {
  if (VERBOSE) {
    console.error('run first')
  }

  const first = await peakRss(run)

  if (VERBOSE) {
    console.error(`run warm ${first.ms} ms`)
  }

  const warm = ONCE ? first : await peakRss(run)

  if (VERBOSE) {
    console.error(`run done ${warm.ms} ms`)
  }

  return {
    firstMs: Math.round(first.ms),
    warmMs: Math.round(warm.ms),
    peakMb: Math.round(Math.max(first.peak, warm.peak) / MB),
    peakChildrenMb: Math.max(first.peakChildren, warm.peakChildren),
    first: first.value,
  }
}

function changedStats(before, after) {
  let changed = 0
  let minX = before.width
  let minY = before.height
  let maxX = 0
  let maxY = 0

  for (let y = 0; y < before.height; y += 1) {
    for (let x = 0; x < before.width; x += 1) {
      const index = (y * before.width + x) * 4
      const delta =
        Math.abs((before.data[index] ?? 0) - (after.data[index] ?? 0)) +
        Math.abs((before.data[index + 1] ?? 0) - (after.data[index + 1] ?? 0)) +
        Math.abs((before.data[index + 2] ?? 0) - (after.data[index + 2] ?? 0))

      if (delta > 12) {
        changed += 1
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      }
    }
  }

  return { changed, minX, minY, maxX, maxY }
}

function regionArea(bounds, width, height) {
  if (bounds.maxX < bounds.minX || bounds.maxY < bounds.minY) {
    return 0
  }

  return ((bounds.maxX - bounds.minX + 1) * (bounds.maxY - bounds.minY + 1)) / (width * height)
}

function luminanceNoise(image) {
  let total = 0
  let totalSquared = 0
  let count = 0

  for (let y = 1; y < image.height - 1; y += 1) {
    for (let x = 1; x < image.width - 1; x += 1) {
      const index = (y * image.width + x) * 4
      const center =
        ((image.data[index] ?? 0) + (image.data[index + 1] ?? 0) + (image.data[index + 2] ?? 0)) / 3
      let sum = 0

      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          const neighbour = ((y + offsetY) * image.width + x + offsetX) * 4

          sum +=
            ((image.data[neighbour] ?? 0) +
              (image.data[neighbour + 1] ?? 0) +
              (image.data[neighbour + 2] ?? 0)) /
            3
        }
      }

      const residual = center - sum / 9

      total += residual
      totalSquared += residual * residual
      count += 1
    }
  }

  if (count === 0) {
    return 0
  }

  const mean = total / count

  return Math.sqrt(Math.max(0, totalSquared / count - mean * mean))
}

function saturation(image) {
  let total = 0
  let count = 0

  for (let index = 0; index < image.data.length; index += 4) {
    const red = image.data[index] ?? 0
    const green = image.data[index + 1] ?? 0
    const blue = image.data[index + 2] ?? 0
    const max = Math.max(red, green, blue)
    const min = Math.min(red, green, blue)

    if (max > 0) {
      total += (max - min) / max
      count += 1
    }
  }

  return count === 0 ? 0 : total / count
}

async function rgbaOf(file) {
  return restoreImageModule.decodeRgba(file)
}

async function rawOf(file) {
  return sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
}

function checkRow(result) {
  return result.pass ? 'pass' : `FAIL ${result.detail}`
}

async function runUpscaleModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const executor = upscaleSession.createRealEsrExecutor({ modelPath })
  const tileSize = await upscale.executorTileSize(executor)
  const scale = 4

  return measure(async () => {
    const result = await upscale.upscaleImage({
      source: PHOTO,
      scale,
      executor,
      plan: null,
      tileSize,
    })
    const file = await writeOutput(
      `${model.id}.${result.format === 'png' ? 'png' : 'jpg'}`,
      result.data,
    )
    const isExact =
      (result.width === 1360 * scale && result.height === 768 * scale) ||
      (result.width === 1360 * 2 && result.height === 768 * 2)

    return {
      file,
      output: `${result.width}x${result.height}`,
      bytes: fileBytes(result.data),
      check: isExact
        ? { pass: true, detail: '' }
        : { pass: false, detail: `${result.width}x${result.height} is not 2x or 4x` },
    }
  })
}

async function runMattingModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const executor = mattingSession.createMattingSessionExecutor({
    modelPath,
    normalization: model.mattingNormalization ?? modelTypes.DEFAULT_MATTING_NORMALIZATION,
    fit: model.mattingFit ?? modelTypes.DEFAULT_MATTING_FIT,
    kernel: model.mattingKernel ?? modelTypes.DEFAULT_MATTING_KERNEL,
  })

  return measure(async () => {
    const result = await matting.removeBackgroundImage({ source: PHOTO, edge: 'soft', executor })
    const file = await writeOutput(`${model.id}.png`, result.data)
    const maskFile = await writeOutput(`${model.id}-mask.png`, result.mask)
    const mask = await sharp(result.mask).greyscale().raw().toBuffer({ resolveWithObject: true })
    const hasZero = mask.data.includes(0)
    const hasFull = mask.data.includes(255)

    return {
      file,
      output: `${result.width}x${result.height}`,
      bytes: fileBytes(result.data),
      extra: maskFile,
      check:
        hasZero && hasFull
          ? { pass: true, detail: '' }
          : { pass: false, detail: 'mask is missing a 0 or 255 region' },
    }
  })
}

async function segmentTensor(file) {
  const decoded = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const side = 1024
  const resized = await sharp(decoded.data, {
    raw: { width: decoded.info.width, height: decoded.info.height, channels: 3 },
  })
    .resize(side, side, { fit: 'fill', kernel: 'linear' })
    .raw()
    .toBuffer()
  const plane = side * side
  const data = new Float32Array(plane * 3)
  const mean = [0.485, 0.456, 0.406]
  const std = [0.229, 0.224, 0.225]

  for (let index = 0; index < plane; index += 1) {
    data[index] = ((resized[index * 3] ?? 0) / 255 - mean[0]) / std[0]
    data[plane + index] = ((resized[index * 3 + 1] ?? 0) / 255 - mean[1]) / std[1]
    data[plane * 2 + index] = ((resized[index * 3 + 2] ?? 0) / 255 - mean[2]) / std[2]
  }

  return data
}

async function maskBytes(file, width, height) {
  const decoded = await sharp(file).greyscale().raw().toBuffer({ resolveWithObject: true })
  const bytes = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceY = Math.min(
        decoded.info.height - 1,
        Math.floor((y * decoded.info.height) / height),
      )
      const sourceX = Math.min(decoded.info.width - 1, Math.floor((x * decoded.info.width) / width))
      const value = decoded.data[sourceY * decoded.info.width + sourceX] ?? 0

      bytes[y * width + x] = value > 127 ? 255 : 0
    }
  }

  return bytes
}

function iou(first, second) {
  let intersection = 0
  let union = 0

  for (let index = 0; index < first.length; index += 1) {
    const a = (first[index] ?? 0) > 0
    const b = (second[index] ?? 0) > 0

    if (a && b) {
      intersection += 1
    }

    if (a || b) {
      union += 1
    }
  }

  return union === 0 ? 1 : intersection / union
}

async function runSegmentModel(model) {
  const encoderPath = await store.findModelFilePath({
    model,
    prefix: 'vision_encoder',
    suffix: '.onnx',
  })
  const decoderPath = await store.findModelFilePath({
    model,
    prefix: 'prompt_encoder_mask_decoder',
    suffix: '.onnx',
  })
  const client = segment.getSam2Client({ encoderPath, decoderPath })
  const decoded = await sharp(SEGMENT_IMAGE).metadata()
  const width = decoded.width ?? 0
  const height = decoded.height ?? 0
  const reference = await maskBytes(SEGMENT_MASK, width, height)

  return measure(async () => {
    const tensor = await segmentTensor(SEGMENT_IMAGE)
    const embeddings = await client.encode(tensor)
    const point = { x: 560 * (1024 / width), y: 384 * (1024 / height), label: 1 }
    const mask = await client.decode({ embeddings, points: [point] })
    const bytes = new Uint8Array(width * height)
    const stride = Math.ceil(mask.width)
    const scaleX = mask.width / width
    const scaleY = mask.height / height

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const sourceY = Math.min(Math.ceil(mask.height) - 1, Math.floor((y + 0.5) * scaleY))
        const sourceX = Math.min(stride - 1, Math.floor((x + 0.5) * scaleX))
        const value = mask.logits[sourceY * stride + sourceX] ?? 0

        bytes[y * width + x] = value > 0 ? 255 : 0
      }
    }

    const file = await writeOutput(
      `${model.id}-segment.png`,
      await pngOfRaw(bytes, width, height, 1),
    )
    const score = iou(bytes, reference)

    return {
      file,
      output: `${width}x${height}`,
      bytes: bytes.length,
      check:
        score >= 0.8
          ? { pass: true, detail: `IoU ${score.toFixed(3)}` }
          : { pass: false, detail: `IoU ${score.toFixed(3)} is below 0.8` },
    }
  })
}

async function runCleanUpModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const kind = model.id.startsWith('migan') ? 'migan' : 'lama'
  const executor = cleanUpSession.createCleanUpExecutor({ modelPath, kind })
  const source = await rgbaOf(SEGMENT_IMAGE)
  const mask = new Uint8Array(source.width * source.height)
  const left = Math.floor(source.width * 0.3)
  const right = Math.floor(source.width * 0.7)
  const top = Math.floor(source.height * 0.3)
  const bottom = Math.floor(source.height * 0.7)
  const clear = 12

  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      mask[y * source.width + x] = 255
    }
  }

  return measure(async () => {
    const result = await cleanUp.cleanUpImage({ sourceFile: SEGMENT_IMAGE, mask, executor })
    const file = await writeOutput(`${model.id}.${result.ext}`, result.data)
    const decoded = await rgbaOf(file)
    let maxOutside = 0

    for (let y = 0; y < source.height; y += 1) {
      for (let x = 0; x < source.width; x += 1) {
        const isClear =
          x < left - clear || x >= right + clear || y < top - clear || y >= bottom + clear

        if (isClear) {
          const index = (y * source.width + x) * 4

          for (let channel = 0; channel < 3; channel += 1) {
            maxOutside = Math.max(
              maxOutside,
              Math.abs((source.data[index + channel] ?? 0) - (decoded.data[index + channel] ?? 0)),
            )
          }
        }
      }
    }

    return {
      file,
      output: `${result.width}x${result.height}`,
      bytes: fileBytes(result.data),
      check:
        maxOutside === 0
          ? { pass: true, detail: 'outside byte-identical' }
          : { pass: false, detail: `outside changed by ${maxOutside}` },
    }
  })
}

async function restorePaths() {
  return restoreModels.resolveRestoreModels('faces')
}

async function runFaceDetectModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const detector = restoreSession.createFaceDetector({ modelPath })
  const image = await rgbaOf(PHOTO)

  return measure(async () => {
    const faces = await detector.detect(image)

    return {
      file: '',
      output: `${faces.length} faces`,
      bytes: 0,
      check:
        faces.length > 0
          ? { pass: true, detail: '' }
          : { pass: false, detail: 'no face found on photo.jpg' },
    }
  })
}

async function runFacesModel(model) {
  const paths = await restorePaths()

  if (!paths.faceDetectorPath || !paths.faceGeneratorPath) {
    throw new Error('The face models are not installed')
  }

  const detector = restoreSession.createFaceDetector({ modelPath: paths.faceDetectorPath })
  const generator = restoreSession.createFaceGenerator({ modelPath: paths.faceGeneratorPath })
  const image = await rgbaOf(PHOTO)

  return measure(async () => {
    const result = await restoreFacesModule.restoreFaces({ image, detector, generator })
    const png = await pngOfRaw(result.image.data, result.image.width, result.image.height, 4)
    const file = await outputImage(`${model.id}.png`, png)
    const changed = changedStats(image, result.image)
    const area = regionArea(changed, image.width, image.height)
    const hasFace = result.faces.length > 0

    return {
      file,
      output: `${result.faces.length} faces`,
      bytes: png.length,
      check:
        hasFace && changed.changed > 0 && area > 0 && area < 0.5
          ? { pass: true, detail: `changed ${(area * 100).toFixed(1)}%` }
          : {
              pass: false,
              detail: `changed ${changed.changed} px area ${(area * 100).toFixed(1)}%`,
            },
    }
  })
}

async function runDenoiseModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const executor = restoreSession.createDenoiser({ modelPath })
  const image = await rgbaOf(PHOTO)
  const before = luminanceNoise(image)

  return measure(async () => {
    const result = await restoreDenoiseModule.denoiseImage({ image, executor })
    const after = luminanceNoise(result)
    const png = await pngOfRaw(result.data, result.width, result.height, 4)
    const file = await outputImage(`${model.id}.png`, png)

    return {
      file,
      output: `${result.width}x${result.height}`,
      bytes: png.length,
      check:
        after < before
          ? { pass: true, detail: `noise ${before.toFixed(2)} to ${after.toFixed(2)}` }
          : { pass: false, detail: `noise ${before.toFixed(2)} to ${after.toFixed(2)}` },
    }
  })
}

async function runColorizeModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const executor = restoreSession.createColorizer({ modelPath })
  const image = await rgbaOf(GRAY)
  const before = saturation(image)

  return measure(async () => {
    const result = await restoreColorizeModule.colorizeImage({ image, executor })
    const after = saturation(result)
    const png = await pngOfRaw(result.data, result.width, result.height, 4)
    const file = await outputImage(`${model.id}.png`, png)

    return {
      file,
      output: `${result.width}x${result.height}`,
      bytes: png.length,
      check:
        after > before
          ? { pass: true, detail: `saturation ${before.toFixed(3)} to ${after.toFixed(3)}` }
          : { pass: false, detail: `saturation ${before.toFixed(3)} to ${after.toFixed(3)}` },
    }
  })
}

async function depthMapFor(modelPath) {
  const depth = await depthModule.resolveDepth()
  const executor = blurSession.createDepthExecutor({
    modelPath,
    size: depth.preprocessor.size,
    multipleOf: depth.preprocessor.multipleOf,
    resample: depth.preprocessor.resample,
    mean: depth.preprocessor.mean,
    std: depth.preprocessor.std,
  })
  const image = await rgbaOf(PHOTO)
  const map = await executor.run(image)
  const oriented = blurEngine.orientDepth(
    blurEngine.normalizeDepth(map.data),
    depth.model.depthMode ?? 'inverse',
  )

  return {
    image,
    depth: { data: oriented, width: map.width, height: map.height },
  }
}

function meanRegion(data, width, x0, x1, y0, y1) {
  let total = 0
  let count = 0

  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      total += data[y * width + x] ?? 0
      count += 1
    }
  }

  return count === 0 ? 0 : total / count
}

async function runDepthModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })

  return measure(async () => {
    const { depth } = await depthMapFor(modelPath)
    const near = meanRegion(
      depth.data,
      depth.width,
      Math.floor(depth.width * 0.4),
      Math.floor(depth.width * 0.6),
      Math.floor(depth.height * 0.8),
      depth.height,
    )
    const far = meanRegion(
      depth.data,
      depth.width,
      0,
      depth.width,
      0,
      Math.floor(depth.height * 0.2),
    )
    const bytes = Uint8Array.from(depth.data, (value) => {
      return Math.round(value * 255)
    })
    const png = await pngOfRaw(bytes, depth.width, depth.height, 1)
    const file = await outputImage(`${model.id}.png`, png)

    return {
      file,
      output: `${depth.width}x${depth.height}`,
      bytes: png.length,
      check:
        near > far
          ? { pass: true, detail: `near ${near.toFixed(3)} far ${far.toFixed(3)}` }
          : { pass: false, detail: `near ${near.toFixed(3)} far ${far.toFixed(3)}` },
    }
  })
}

function pixelOf(image, x, y) {
  const index = (y * image.width + x) * 4

  return [image.data[index] ?? 0, image.data[index + 1] ?? 0, image.data[index + 2] ?? 0]
}

function pixelDiff(image, result, x, y) {
  const source = pixelOf(image, x, y)
  const output = pixelOf(result, x, y)

  return (
    Math.abs(source[0] - output[0]) +
    Math.abs(source[1] - output[1]) +
    Math.abs(source[2] - output[2])
  )
}

function srgbLinear(value) {
  const channel = value / 255

  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

function labCurve(value) {
  return value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116
}

function labOf(color) {
  const red = srgbLinear(color[0])
  const green = srgbLinear(color[1])
  const blue = srgbLinear(color[2])
  const x = (red * 0.4124 + green * 0.3576 + blue * 0.1805) / 0.95047
  const y = red * 0.2126 + green * 0.7152 + blue * 0.0722
  const z = (red * 0.0193 + green * 0.1192 + blue * 0.9505) / 1.08883

  return [
    116 * labCurve(y) - 16,
    500 * (labCurve(x) - labCurve(y)),
    200 * (labCurve(y) - labCurve(z)),
  ]
}

function deltaE(left, right) {
  const a = labOf(left)
  const b = labOf(right)

  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

async function maskFloatOf(file, width, height) {
  const decoded = await sharp(file)
    .greyscale()
    .resize(width, height, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const data = new Float32Array(width * height)

  for (let index = 0; index < data.length; index += 1) {
    data[index] = (decoded.data[index] ?? 0) / 255
  }

  return { data, width, height }
}

function ringColor(image, bounds) {
  const { minX, minY, maxX, maxY } = bounds
  const offset = 6
  const points = []

  for (let x = Math.max(0, minX); x <= Math.min(image.width - 1, maxX); x += 1) {
    if (minY - offset >= 0) {
      points.push([x, minY - offset])
    }

    if (maxY + offset < image.height) {
      points.push([x, maxY + offset])
    }
  }

  for (let y = Math.max(0, minY); y <= Math.min(image.height - 1, maxY); y += 1) {
    if (minX - offset >= 0) {
      points.push([minX - offset, y])
    }

    if (maxX + offset < image.width) {
      points.push([maxX + offset, y])
    }
  }

  let red = 0
  let green = 0
  let blue = 0

  for (const [x, y] of points) {
    const color = pixelOf(image, x, y)

    red += color[0]
    green += color[1]
    blue += color[2]
  }

  const count = Math.max(1, points.length)

  return [red / count, green / count, blue / count]
}

function portraitMetrics({ image, result, mask }) {
  let subjectDiff = 0
  let subjectCount = 0
  let backgroundDiff = 0
  let backgroundCount = 0
  let subjectRed = 0
  let subjectGreen = 0
  let subjectBlue = 0
  const bounds = {
    minX: image.width,
    minY: image.height,
    maxX: -1,
    maxY: -1,
  }

  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const value = mask.data[y * image.width + x] ?? 0
      const diff = pixelDiff(image, result, x, y)

      if (value >= 0.95) {
        const color = pixelOf(image, x, y)

        subjectDiff += diff
        subjectCount += 1
        subjectRed += color[0]
        subjectGreen += color[1]
        subjectBlue += color[2]
        bounds.minX = Math.min(bounds.minX, x)
        bounds.minY = Math.min(bounds.minY, y)
        bounds.maxX = Math.max(bounds.maxX, x)
        bounds.maxY = Math.max(bounds.maxY, y)
      }

      if (value <= 0.05) {
        backgroundDiff += diff
        backgroundCount += 1
      }
    }
  }

  const subjectColor = [subjectRed, subjectGreen, subjectBlue].map((total) => {
    return total / Math.max(1, subjectCount)
  })
  const subjectDelta = subjectDiff / Math.max(1, subjectCount)
  const backgroundDelta = backgroundDiff / Math.max(1, backgroundCount)
  const ringDelta = deltaE(subjectColor, ringColor(result, bounds))
  const pass = subjectCount > 0 && subjectDelta <= 4 && backgroundDelta >= 10 && ringDelta >= 10

  return {
    pass,
    detail: `subject ${subjectDelta.toFixed(1)} bg ${backgroundDelta.toFixed(1)} ring ${ringDelta.toFixed(1)}`,
  }
}

async function runBlurModel() {
  const depthReady = await depthModule.depthAvailability()
  const subjectReady = await blurSubject.subjectAvailability()

  if (!depthReady.enabled) {
    return { skipped: `skipped: ${depthReady.reason}` }
  }

  if (!subjectReady.enabled) {
    return { skipped: `skipped: ${subjectReady.reason}` }
  }

  const depth = await depthModule.resolveDepth()
  const modelPath = await store.findModelFilePath({ model: depth.model, suffix: '.onnx' })

  return measure(async () => {
    const { image, depth: map } = await depthMapFor(modelPath)
    const subject = await blurSubject.resolveSubject()
    const executor = blurSubject.createSubjectExecutor(subject)
    const matted = await matting.removeBackgroundImage({ source: PHOTO, edge: 'soft', executor })
    const mask = await maskFloatOf(matted.mask, image.width, image.height)
    const pixels = await blurEngine.blurPixels({ image, depth: map, subject: mask, strength: 100 })
    const result = { data: pixels, width: image.width, height: image.height }
    const file = await outputImage(
      'portrait.png',
      await pngOfRaw(pixels, image.width, image.height, 4),
    )

    return {
      file,
      output: `${image.width}x${image.height}`,
      bytes: fileBytes(pixels),
      check: portraitMetrics({ image, result, mask }),
    }
  })
}

async function extractFrames(target) {
  await fs.mkdir(target, { recursive: true })
  await runFile(FFMPEG, ['-y', '-i', CLIP, path.join(target, '%06d.png')])

  const names = await fs.readdir(target)
  const frames = names.filter((name) => name.endsWith('.png')).sort()

  return frames.map((name) => {
    return path.join(target, name)
  })
}

async function samePixels(first, second) {
  const a = await rawOf(first)
  const b = await rawOf(second)

  if (a.data.length !== b.data.length) {
    return false
  }

  return a.data.equals(b.data)
}

async function runRifeModel(model) {
  if (VERBOSE) {
    console.error('rife: resolve')
  }

  const modelPath = await smoothModels.resolveRifeModelPath()
  const inputDir = path.join(OUT_ROOT, 'frames', model.id)
  const outputDir = path.join(OUT_ROOT, 'smooth', model.id)
  const frames = await extractFrames(inputDir)

  if (VERBOSE) {
    console.error(`rife: ${frames.length} frames`)
  }

  await fs.rm(outputDir, { recursive: true, force: true })

  return measure(async () => {
    const engine = smoothSession.createRifeEngine({ modelPath })
    const count = await smoothFramesModule.smoothFrames({
      frames,
      outDir: outputDir,
      mode: '2x',
      engine,
      signal: new AbortController().signal,
    })
    const names = await fs.readdir(outputDir)
    const outputs = names.filter((name) => name.endsWith('.png')).sort()
    const beforeCut = outputs[46]
    const atCut = outputs[47]
    const isRepeated =
      beforeCut && atCut
        ? await samePixels(path.join(outputDir, beforeCut), path.join(outputDir, atCut))
        : false
    const expected = frames.length * 2

    return {
      file: outputDir,
      output: `${count} frames`,
      bytes: count,
      check:
        count === expected && isRepeated
          ? { pass: true, detail: `${count} frames, cut repeats` }
          : {
              pass: false,
              detail: `${count} frames expected ${expected}, cut repeat ${isRepeated}`,
            },
    }
  })
}

const RUNNERS = {
  upscale: runUpscaleModel,
  matting: runMattingModel,
  segment: runSegmentModel,
  clean_up: runCleanUpModel,
  depth: runDepthModel,
  blur_background: runBlurModel,
  face_detect: runFaceDetectModel,
  interpolate: runRifeModel,
  restore: null,
}

function restoreRunner(model) {
  if (model.id === 'gfpgan-1-4') {
    return runFacesModel
  }

  if (model.id === 'nafnet-sidd') {
    return runDenoiseModel
  }

  return runColorizeModel
}

async function waitForChildGone(pids) {
  const started = performance.now()

  while (performance.now() - started < 5000) {
    const current = poolModule.modelPool.stats().pids
    const isGone = pids.every((pid) => {
      return !current.includes(pid)
    })

    if (isGone) {
      return Math.round(performance.now() - started)
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 20)
    })
  }

  return -1
}

/**
 * Runs a real upscale, cancels it after a second and proves the child died and
 * the pool starts a fresh one. Returns the number of failures.
 */
async function runCancelProbe() {
  const model = manifest.listBuiltinModels().find((entry) => {
    return entry.role === 'upscale' && entry.id === 'realesr-x4v3'
  })

  if (isNil(model)) {
    throw new Error('realesr-x4v3 is not in the manifest')
  }

  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const executor = upscaleSession.createRealEsrExecutor({ modelPath })
  const tileSize = await upscale.executorTileSize(executor)
  const controller = new AbortController()
  const run = upscale.upscaleImage({
    source: PHOTO,
    scale: 4,
    executor,
    plan: null,
    tileSize,
    signal: controller.signal,
  })
  const settled = run.then(
    () => {
      return null
    },
    (error) => {
      return error instanceof Error ? error : new Error(String(error))
    },
  )

  await new Promise((resolve) => {
    setTimeout(resolve, 1000)
  })

  const pids = poolModule.modelPool.stats().pids
  const abortAt = performance.now()

  controller.abort()

  const error = await settled
  const abortMs = Math.round(performance.now() - abortAt)

  if (isNil(error)) {
    throw new Error('The upscale finished before the cancel fired')
  }

  const goneMs = await waitForChildGone(pids)
  const nextAt = performance.now()
  const next = upscaleSession.createRealEsrExecutor({ modelPath })

  await upscale.executorTileSize(next)

  const nextMs = Math.round(performance.now() - nextAt)
  const isKilled = goneMs >= 0 && goneMs < 1000
  const isNext = nextMs < 2000
  const isAbort = abortMs < 100

  await poolModule.modelPool.close()

  console.log(
    `cancel: abort rejected in ${abortMs} ms, children ${pids.join(',')} gone in ${goneMs} ms, ` +
      `next upscale ready in ${nextMs} ms`,
  )
  console.log(
    `cancel: ${isAbort && isKilled && isNext ? 'pass' : 'FAIL'} ` +
      `abort<100 ${isAbort}, kill<1000 ${isKilled}, next<2000 ${isNext}\n`,
  )

  return isAbort && isKilled && isNext ? 0 : 1
}

async function main() {
  if (CANCEL) {
    return runCancelProbe()
  }

  if (FFMPEG === '') {
    throw new Error('Set UNPLATFORM_FFMPEG or FFMPEG_PATH to the ffmpeg binary')
  }

  const ffmpegOk = await fs.access(FFMPEG, fsConstants.X_OK).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )

  if (!ffmpegOk) {
    throw new Error(`ffmpeg is not executable at ${FFMPEG}`)
  }

  await fs.mkdir(OUT_ROOT, { recursive: true })

  const only = process.argv.find((arg) => arg.startsWith('--only='))?.split('=')[1]

  // Warm the codec so its native pool is part of the base, not the model run.
  await sharp(PHOTO).removeAlpha().raw().toBuffer()
  await sharp(GRAY).greyscale().raw().toBuffer()

  const baseRss = Math.round(process.memoryUsage().rss / MB)
  const models = manifest.listBuiltinModels()
  const rows = []
  let failed = 0

  for (const model of models) {
    if (!isNil(only) && model.id !== only) {
      continue
    }

    const installed = await store.isModelInstalled(model)

    if (!installed) {
      if (!isNil(only)) {
        failed += 1
      }

      rows.push({
        model: model.id,
        tool: model.role,
        'first ms': 0,
        'warm ms': 0,
        'main MB': 0,
        'child MB': 0,
        output: '-',
        bytes: 0,
        check: toolTypes.TOOL_MODEL_MISSING_ERROR,
      })

      continue
    }

    const runner = model.role === 'restore' ? restoreRunner(model) : RUNNERS[model.role]

    if (!runner) {
      continue
    }

    try {
      const result = await runner(model)

      rows.push({
        model: model.id,
        tool: model.role,
        'first ms': result.firstMs,
        'warm ms': result.warmMs,
        'main MB': result.peakMb,
        'child MB': result.peakChildrenMb,
        output: result.first.output,
        bytes: result.first.bytes,
        check: checkRow(result.first.check),
      })

      if (!result.first.check.pass) {
        failed += 1
      }

      if (VERBOSE) {
        console.error(`${model.id} after ${Math.round(process.memoryUsage().rss / MB)} MB`)
      }
    } catch (error) {
      failed += 1
      rows.push({
        model: model.id,
        tool: model.role,
        'first ms': 0,
        'warm ms': 0,
        'main MB': 0,
        'child MB': 0,
        output: 'error',
        bytes: 0,
        check: `FAIL ${error instanceof Error ? error.message : String(error)}`,
      })
    }
  }

  const isPortraitOnly = isNil(only) || only === 'blur_background'

  if (isPortraitOnly) {
    try {
      const result = await runBlurModel()

      if (result.skipped) {
        rows.push({
          model: 'portrait',
          tool: 'blur_background',
          'first ms': 0,
          'warm ms': 0,
          'main MB': 0,
          'child MB': 0,
          output: '-',
          bytes: 0,
          check: result.skipped,
        })
      } else {
        rows.push({
          model: 'portrait',
          tool: 'blur_background',
          'first ms': result.firstMs,
          'warm ms': result.warmMs,
          'main MB': result.peakMb,
          'child MB': result.peakChildrenMb,
          output: result.first.output,
          bytes: result.first.bytes,
          check: checkRow(result.first.check),
        })

        if (!result.first.check.pass) {
          failed += 1
        }
      }
    } catch (error) {
      failed += 1
      rows.push({
        model: 'portrait',
        tool: 'blur_background',
        'first ms': 0,
        'warm ms': 0,
        'main MB': 0,
        'child MB': 0,
        output: 'error',
        bytes: 0,
        check: `FAIL ${error instanceof Error ? error.message : String(error)}`,
      })
    }
  }

  const peakMain = Math.round(process.memoryUsage().rss / MB)

  await poolModule.modelPool.close()
  await settle()

  const afterStats = poolModule.modelPool.stats()
  const afterUnload = Math.round(process.memoryUsage().rss / MB)
  const afterChildren = childRssMb()
  const peakChildren = rows.reduce((peak, row) => {
    return Math.max(peak, row['child MB'])
  }, 0)
  const isClose = afterUnload - baseRss <= 300

  if (!isClose) {
    failed += 1
  }

  console.log(`\nOutput: ${OUT_ROOT}\n`)
  console.table(rows)
  console.log(
    `\nbase RSS ${baseRss} MB, peak main ${peakMain} MB, peak children ${peakChildren} MB, ` +
      `after unload main ${afterUnload} MB, children ${afterChildren} MB, ` +
      `pool ${afterStats.loaded} models ${afterStats.estimatedMb} MB, failures ${failed}\n`,
  )
  console.log(`after unload main is ${isClose ? 'within' : 'over'} 300 MB of base\n`)

  return failed
}

const failures = await main()

process.exitCode = failures > 0 ? 1 : 0
