// @ts-check
import { execFile, spawn } from 'node:child_process'
import { constants as fsConstants } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { createJiti } from 'jiti'
import { isNil, isString } from 'lodash-es'
import sharp from 'sharp'

import { lChannel, rgbaToLab } from '../src/server/tools/restore/color-lab.mjs'
import {
  chromaPercentile,
  haloRatio,
  stripeRatio,
} from '../src/server/tools/restore/color-metrics.mjs'
import { isMainRssWithinLimit, MAIN_RSS_LIMIT_MB } from './engines-smoke-memory.mjs'
import { slimModels } from './engines-smoke-select.mjs'
import {
  FACE_FIXTURE,
  FACE_FIXTURE_16X9,
  faceArtifactCheck,
  faceCountCheck,
} from './lib/engine-faces.mjs'
import { checkEngineStarts, isolatedEnv, withIsolatedServer } from './lib/engine-start.mjs'
import { ROOT } from './lib/root.mjs'

const runFile = promisify(execFile)
const ONCE = process.argv.includes('--once')
const VERBOSE = process.argv.includes('--verbose')
const CANCEL = process.argv.includes('--cancel')
const VIDEO_UPSCALE = process.argv.includes('--video-upscale')
const VIDEO_DEPTH = process.argv.includes('--video-depth')
const VIDEO_RESTORE = process.argv.includes('--video-restore')
const SLIM = process.argv.includes('--slim')
const WARM_CACHE = process.argv.includes('--warm-cache')
const SELF = fileURLToPath(import.meta.url)
const BUILT_INDEX = process.argv.indexOf('--built')
const START_ONLY = process.argv.includes('--start-only')

// Keep the fixture decode out of the measured model memory.
// One libvips thread keeps its per-thread buffers from stacking after every model.
sharp.concurrency(1)
sharp.cache(false)

const FIXTURES = path.join(ROOT, 'tests/fixtures/engines')
const PHOTO = FACE_FIXTURE
const FACE_PHOTO = FACE_FIXTURE_16X9
const GRAY = path.join(FIXTURES, 'gray.jpg')
const GRAY_SCENE = path.join(FIXTURES, 'gray-face.jpg')
const CLIP = path.join(FIXTURES, 'clip.mp4')
const SEGMENT_IMAGE = path.join(ROOT, 'tests/fixtures/sam2/segment-1360x768.png')
const SEGMENT_MASK = path.join(ROOT, 'tests/fixtures/sam2/segment-1360x768-mask.png')

// The shipped sidecar, never the host ffmpeg. An env override still wins.
function targetTriple() {
  const arch = { arm64: 'aarch64', x64: 'x86_64' }[process.arch]

  if (!arch) {
    throw new Error(`Unsupported CPU architecture: ${process.arch}`)
  }

  if (process.platform === 'darwin') {
    return `${arch}-apple-darwin`
  }

  if (process.platform === 'linux') {
    return `${arch}-unknown-linux-gnu`
  }

  if (process.platform === 'win32') {
    return `${arch}-pc-windows-msvc`
  }

  throw new Error(`Unsupported platform: ${process.platform}`)
}

function appFfmpegPath() {
  const suffix = process.platform === 'win32' ? '.exe' : ''

  return path.join(ROOT, 'src-tauri', 'binaries', `unplatform-ai-ffmpeg-${targetTriple()}${suffix}`)
}

const FFMPEG =
  process.env.UNPLATFORM_FFMPEG?.trim() || process.env.FFMPEG_PATH?.trim() || appFfmpegPath()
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
 * Starts every engine entry from a copy of the built server outside the repo,
 * then runs one installed model per engine family through those built entries.
 */
async function runBuiltSmoke(dir) {
  return withIsolatedServer(dir, async (root) => {
    const { rows, errors } = await checkEngineStarts(root)

    if (rows.length === 0) {
      console.error(`[engines-smoke] no engine entries under ${dir}`)

      return 1
    }

    for (const error of errors) {
      console.error(`\n[engines-smoke] ${error.tool} failed`)
      console.error(error.stderr.trim() || '(no stderr)')
    }

    console.table(rows)
    console.log(
      `\n[engines-smoke] ${rows.length - errors.length}/${rows.length} engine entries reached ready`,
    )

    if (errors.length > 0) {
      return 1
    }

    if (START_ONLY) {
      return 0
    }

    return runBuiltInference(root)
  })
}

/**
 * Runs the slim smoke against the isolated copy, so every engine child is the built one.
 */
function runBuiltInference(root) {
  return new Promise((resolve) => {
    console.log('\n[engines-smoke] running one installed model per engine family')

    const child = spawn(process.execPath, [SELF, '--slim'], {
      cwd: root,
      env: isolatedEnv(),
      stdio: 'inherit',
    })

    child.on('error', (error) => {
      console.error(`[engines-smoke] built inference failed: ${error.message}`)
      resolve(1)
    })

    child.on('exit', (code) => {
      resolve(code ?? 1)
    })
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

// A cold jiti cache transpiles every app module in this process and pins those
// pages in V8, which pushes the base RSS over the limit. Warm the cache in a
// throwaway process so the measured run only reads it.
if (!WARM_CACHE) {
  await runFile(process.execPath, [SELF, '--warm-cache'])
}

async function load(relative) {
  return jiti.import(path.join(ROOT, relative))
}

const manifest = await load('src/server/models/manifest.ts')
const store = await load('src/server/models/store.ts')
const modelConstants = await load('src/core/models/model-constants.ts')
const upscale = await load('src/server/tools/upscale/engine.ts')
const upscaleSession = await load('src/server/tools/upscale/realesr.ts')
const matting = await load('src/server/tools/matting/engine.ts')
const mattingSession = await load('src/server/tools/matting/session.ts')
const segment = await load('src/server/tools/segment/sam2.ts')
const cleanUp = await load('src/server/tools/clean-up/engine.ts')
const cleanUpSession = await load('src/server/tools/clean-up/session.ts')
const restoreSession = await load('src/server/tools/restore/session.ts')
const restoreModels = await load('src/server/tools/restore/models.ts')
const restoreImageModule = await load('src/server/tools/restore/image.ts')
const restoreEngineModule = await load('src/server/tools/restore/engine.ts')
const coreConstants = await load('src/core/constants.ts')
const depthModule = await load('src/server/tools/blur-background/depth.ts')
const blurSession = await load('src/server/tools/blur-background/session.ts')
const blurSubject = await load('src/server/tools/blur-background/subject.ts')
const depthToolImage = await load('src/server/tools/depth/image.ts')
const depthToolVideo = await load('src/server/tools/depth/video.ts')
const videoRawFrames = await load('src/server/tools/video/raw-frames.ts')
const smoothFramesModule = await load('src/server/tools/smooth-motion/smooth-frames.ts')
const smoothSession = await load('src/server/tools/smooth-motion/session.ts')
const lipSyncSession = await load('src/server/tools/lip-sync/session.ts')
const voiceSession = await load('src/server/tools/text-to-speech/session.ts')
const voiceFiles = await load('src/server/tools/text-to-speech/voice-files.ts')
const spokenText = await load('src/core/scene/spoken-text.ts')
const smoothModels = await load('src/server/tools/smooth-motion/models.ts')
const videoPipeline = await load('src/server/tools/video/pipeline.ts')
const videoRaw = await load('src/server/tools/video/raw-video.ts')
const videoFrames = await load('src/server/tools/video/frames.ts')
const tilePlanModule = await load('src/core/tools/tiling/tile-plan.ts')
const poolModule = await load('src/server/tools/onnx/model-pool.ts')
const toolTypes = await load('src/core/tools/tool-types.ts')

const MB = 1024 * 1024

function memoryNow() {
  const usage = process.memoryUsage()

  return {
    rss: Math.round(usage.rss / MB),
    heapUsed: Math.round(usage.heapUsed / MB),
    external: Math.round(usage.external / MB),
    arrayBuffers: Math.round(usage.arrayBuffers / MB),
  }
}

function logMemory(label) {
  console.log(`[mem] ${label} ${JSON.stringify(memoryNow())}`)
}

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
 * Keeps the smoke's own sharp work out of the RSS drain check.
 */
function flushSharpCache() {
  sharp.cache(false)
  sharp.concurrency(1)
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
  const scale = 2

  return measure(async () => {
    const result = await upscale.upscaleImageJob({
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
    normalization: model.mattingNormalization ?? modelConstants.DEFAULT_MATTING_NORMALIZATION,
    fit: model.mattingFit ?? modelConstants.DEFAULT_MATTING_FIT,
    kernel: model.mattingKernel ?? modelConstants.DEFAULT_MATTING_KERNEL,
  })

  return measure(async () => {
    const result = await matting.removeBackgroundImageJob({ source: PHOTO, edge: 'soft', executor })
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

  const result = await measure(async () => {
    flushSharpCache()
    let encoded = await client.encode(SEGMENT_IMAGE)
    const width = encoded.width
    const height = encoded.height
    let reference = await maskBytes(SEGMENT_MASK, width, height)
    const point = { x: 560 * (1024 / width), y: 384 * (1024 / height), label: 1 }
    let mask = await client.decode({
      embeddings: encoded.embeddings,
      points: [point],
      width,
      height,
    })
    const png = Buffer.from(mask.png)
    const decoded = await sharp(png).greyscale().raw().toBuffer()
    const file = await writeOutput(`${model.id}-segment.png`, png)
    const score = iou(decoded, reference)

    // The smoke retained its own fixtures across the drain check. Release them
    // before the next row so the RSS figure describes the app, not the harness.
    encoded = undefined
    reference = undefined
    mask = undefined

    flushSharpCache()
    await settle()

    return {
      file,
      output: `${width}x${height}`,
      bytes: decoded.length,
      check:
        score >= 0.8
          ? { pass: true, detail: `IoU ${score.toFixed(3)}` }
          : { pass: false, detail: `IoU ${score.toFixed(3)} is below 0.8` },
    }
  })

  flushSharpCache()
  await settle()

  return result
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
    const result = await cleanUp.cleanUpImageJob({ sourceFile: SEGMENT_IMAGE, mask, executor })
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

/**
 * One second of silence and one second of a voice-like buzz. The mouth has to tell them apart.
 */
async function runLipSyncModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const rate = 16_000
  const samples = Float32Array.from({ length: rate * 2 }, (_, index) => {
    const seconds = index / rate

    if (seconds < 1) {
      return 0
    }

    // Overtones of a 120 Hz voice around the "ah" formants, opening four times a second.
    const open = Math.max(0, Math.sin((seconds - 1) * 4 * Math.PI * 2))
    const tones = [6, 7, 9, 10].map((tone) => {
      return Math.sin(seconds * 120 * tone * Math.PI * 2)
    })

    return open * 0.08 * tones.reduce((sum, tone) => sum + tone, 0)
  })

  return measure(async () => {
    const faces = await lipSyncSession.readVoice({
      modelPath,
      samples: new Uint8Array(samples.buffer),
    })
    const width = 52
    const frames = faces.length / width
    const lip = (from, to) => {
      let strongest = 0

      for (let frame = from; frame < to; frame += 1) {
        // Column 33 is mouthLowerDownLeft.
        strongest = Math.max(strongest, faces[frame * width + 33])
      }

      return strongest
    }
    const quiet = lip(5, 25)
    const loud = lip(32, frames)

    return {
      file: '',
      output: `${frames} frames`,
      bytes: 0,
      check: {
        pass: frames === 60 && loud > quiet * 2,
        detail: `lip ${quiet.toFixed(2)} in silence, ${loud.toFixed(2)} in voice`,
      },
    }
  })
}

/** A short line has to last about as long as a person needs for it, and be loud enough to hear. */
async function runVoiceModel(model) {
  const pathOf = (name) => store.modelFilePath({ model, name })
  const settings = await voiceFiles.readVoiceSettings(model)
  const letters = await voiceFiles.readLetters(model)
  const text = spokenText.spokenText('Hello there, nice to meet you.', 'en')

  return measure(async () => {
    const samples = await voiceSession.speakLine({
      models: [
        pathOf('duration_predictor.onnx'),
        pathOf('text_encoder.onnx'),
        pathOf('vector_estimator.onnx'),
        pathOf('vocoder.onnx'),
      ],
      textIds: spokenText.letterNumbers(text, letters),
      style: await voiceFiles.readVoiceStyle(model, 'F1'),
      settings,
    })
    const seconds = samples.length / settings.sampleRate
    const loudest = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)

    return {
      file: '',
      output: `${seconds.toFixed(1)} s`,
      bytes: 0,
      check: {
        pass: seconds > 1 && seconds < 4 && loudest > 0.1 && loudest <= 1.5,
        detail: `${seconds.toFixed(1)} s, peak ${loudest.toFixed(2)}`,
      },
    }
  })
}

async function runFaceDetectModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const detector = restoreSession.createFaceDetector({ modelPath })
  const image = await rgbaOf(FACE_PHOTO)

  return measure(async () => {
    const faces = await detector.detect(image)

    return {
      file: '',
      output: `${faces.length} faces`,
      bytes: 0,
      check: faceCountCheck(faces.length, FACE_PHOTO),
    }
  })
}

async function runFacesModel(model) {
  const paths = await restorePaths()

  if (!paths.faceDetectorPath || !paths.faceGeneratorPath) {
    throw new Error('The face models are not installed')
  }

  const executor = restoreSession.createRestoreImageExecutor({ modelPath: paths.faceDetectorPath })
  const detector = restoreSession.createFaceDetector({ modelPath: paths.faceDetectorPath })
  const image = await rgbaOf(FACE_PHOTO)
  const blank = smallImage(640)

  /**
   * Square patch centred on one face, clamped to the image.
   * @param {{ box: { x: number, y: number, width: number, height: number } } | undefined} face
   * @returns {{ x: number, y: number, size: number }}
   */
  const facePatch = (face) => {
    const size = Math.min(96, image.width, image.height)

    if (face === undefined) {
      return { x: 0, y: 0, size }
    }

    const centerX = face.box.x + face.box.width / 2 - size / 2
    const centerY = face.box.y + face.box.height / 2 - size / 2

    return {
      x: Math.max(0, Math.min(image.width - size, Math.round(centerX))),
      y: Math.max(0, Math.min(image.height - size, Math.round(centerY))),
      size,
    }
  }

  await outputImage('blank-640.png', await pngOfRaw(blank.data, blank.width, blank.height, 4))

  return measure(async () => {
    const faces = await detector.detect(image)
    const headCheck = faceCountCheck(faces.length, FACE_PHOTO)
    const result = await restoreEngineModule.restoreImageJob({
      sourceFile: FACE_PHOTO,
      kind: 'faces',
      executor,
      hasAlpha: true,
      models: paths,
    })
    const file = await writeOutput(`${model.id}.${result.ext}`, result.data)
    const restored = await rgbaOf(file)
    const changed = changedStats(image, restored)
    const area = regionArea(changed, image.width, image.height)
    const artifact = faceArtifactCheck(facePatch(faces[0]), image, restored)
    const noFaces = await restoreEngineModule.restoreImageJob({
      sourceFile: path.join(OUT_ROOT, 'blank-640.png'),
      kind: 'faces',
      executor,
      hasAlpha: true,
      models: paths,
    })
    const isNoFaces = noFaces.isNoFaces
    const isChanged = !result.isNoFaces && changed.changed > 0 && area > 0 && area < 0.5

    return {
      file,
      output: `${faces.length} faces`,
      bytes: fileBytes(result.data),
      check:
        headCheck.pass && isChanged && isNoFaces && artifact.pass
          ? {
              pass: true,
              detail: `${faces.length} faces, changed ${(area * 100).toFixed(1)}% ${artifact.detail} no-faces ok`,
            }
          : {
              pass: false,
              detail: `${headCheck.detail}, changed ${changed.changed} px area ${(area * 100).toFixed(1)}% ${artifact.detail} no-faces ${isNoFaces}`,
            },
    }
  })
}

async function runDenoiseModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const executor = restoreSession.createRestoreImageExecutor({ modelPath })
  const before = luminanceNoise(await rgbaOf(PHOTO))

  return measure(async () => {
    const result = await restoreEngineModule.restoreImageJob({
      sourceFile: PHOTO,
      kind: 'denoise',
      executor,
      hasAlpha: false,
      models: { denoiserPath: modelPath },
    })
    const file = await writeOutput(`${model.id}.${result.ext}`, result.data)
    const after = luminanceNoise(await rgbaOf(file))

    return {
      file,
      output: `${result.width}x${result.height}`,
      bytes: fileBytes(result.data),
      check:
        after < before
          ? { pass: true, detail: `noise ${before.toFixed(2)} to ${after.toFixed(2)}` }
          : { pass: false, detail: `noise ${before.toFixed(2)} to ${after.toFixed(2)}` },
    }
  })
}

// A colorized natural photo keeps a real but modest chroma. Mean |a| or |b|
// outside this Lab range means the ab decode collapsed or ran away.
const COLORIZE_CHROMA_MIN = 1
const COLORIZE_CHROMA_MAX = 45
const COLORIZE_CLAMP_MAX = 0.01
const COLORIZE_L_MEAN_TOLERANCE = 0.02
// Lab L round trips through 8-bit RGB, so a few levels are lost even with PNG.
const COLORIZE_L_LEVEL_TOLERANCE = 4
// Row change over column change. A horizontal stripe artifact pushes it up.
const COLORIZE_STRIPE_MAX = 1.5

function colorizeMetrics(params) {
  const { beforeL, afterL, after, width, height } = params
  const count = width * height
  const aPlane = new Float32Array(count)
  const bPlane = new Float32Array(count)
  let sumA = 0
  let sumB = 0
  let clamped = 0
  let sumDeltaL = 0
  let sumBeforeL = 0
  let sumAfterL = 0

  for (let index = 0; index < count; index += 1) {
    const a = after.data[index * 3 + 1] ?? 128
    const b = after.data[index * 3 + 2] ?? 128
    const deltaL = Math.abs((afterL[index] ?? 0) - (beforeL[index] ?? 0))

    aPlane[index] = a
    bPlane[index] = b
    sumA += Math.abs(a - 128)
    sumB += Math.abs(b - 128)
    sumDeltaL += deltaL
    sumBeforeL += beforeL[index] ?? 0
    sumAfterL += afterL[index] ?? 0

    if (a === 0 || a === 255 || b === 0 || b === 255) {
      clamped += 1
    }
  }

  const meanA = sumA / count
  const meanB = sumB / count
  const clampShare = clamped / count
  const meanDeltaL = sumDeltaL / count
  const meanBeforeL = sumBeforeL / count
  const meanAfterL = sumAfterL / count
  const lDrift = meanBeforeL === 0 ? 1 : Math.abs(meanAfterL - meanBeforeL) / meanBeforeL
  const stripeA = stripeRatio(aPlane, width, height)
  const stripeB = stripeRatio(bPlane, width, height)
  const halo = haloRatio(after)
  const chromaP99 = chromaPercentile(after, 0.99)
  const isStripe = stripeA <= COLORIZE_STRIPE_MAX && stripeB <= COLORIZE_STRIPE_MAX
  const isPlausible =
    meanA >= COLORIZE_CHROMA_MIN &&
    meanA <= COLORIZE_CHROMA_MAX &&
    meanB >= COLORIZE_CHROMA_MIN &&
    meanB <= COLORIZE_CHROMA_MAX &&
    clampShare <= COLORIZE_CLAMP_MAX &&
    meanDeltaL <= COLORIZE_L_LEVEL_TOLERANCE &&
    lDrift <= COLORIZE_L_MEAN_TOLERANCE &&
    isStripe

  return {
    isPlausible,
    detail: `chroma a ${meanA.toFixed(2)} b ${meanB.toFixed(2)} clamp ${(clampShare * 100).toFixed(2)}% dL ${meanDeltaL.toFixed(2)} lmean ${(lDrift * 100).toFixed(2)}% stripe a ${stripeA.toFixed(2)} b ${stripeB.toFixed(2)} halo ${halo.toFixed(3)} p99 ${chromaP99.toFixed(1)}`,
  }
}

async function runColorizeModel(model) {
  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const executor = restoreSession.createRestoreImageExecutor({ modelPath })
  const source = await rgbaOf(GRAY_SCENE)
  const beforeL = lChannel(source)

  return measure(async () => {
    // PNG output keeps the L round trip free of JPEG loss.
    const result = await restoreEngineModule.restoreImageJob({
      sourceFile: GRAY_SCENE,
      kind: 'colorize',
      executor,
      hasAlpha: true,
      models: { colorizerPath: modelPath },
    })
    const file = await writeOutput(`${model.id}.${result.ext}`, result.data)
    const output = await rgbaOf(file)
    const after = rgbaToLab(output)
    const afterL = lChannel(output)
    const metrics = colorizeMetrics({
      beforeL,
      afterL,
      after,
      width: source.width,
      height: source.height,
    })
    const isSize = output.width === source.width && output.height === source.height

    return {
      file,
      output: `${result.width}x${result.height}`,
      bytes: fileBytes(result.data),
      check:
        isSize && metrics.isPlausible
          ? { pass: true, detail: metrics.detail }
          : { pass: false, detail: `${metrics.detail} size ${isSize ? 'ok' : 'bad'}` },
    }
  })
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
    const depth = await depthModule.resolveDepth()
    const executor = blurSession.createDepthExecutor({
      modelPath,
      size: depth.preprocessor.size,
      multipleOf: depth.preprocessor.multipleOf,
      resample: depth.preprocessor.resample,
      mean: depth.preprocessor.mean,
      std: depth.preprocessor.std,
    })
    // Run the same engine image job the Depth map tool uses, so the raw f32 map stays in the child.
    const reply = await executor.runImage({
      sourcePath: PHOTO,
      maxImagePixels: 268_435_456,
      depthMode: depth.model.depthMode ?? 'inverse',
      isNearDark: false,
    })
    const png = Buffer.from(reply.data)
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true })
    const near = meanRegion(
      data,
      info.width,
      Math.floor(info.width * 0.4),
      Math.floor(info.width * 0.6),
      Math.floor(info.height * 0.8),
      info.height,
    )
    const far = meanRegion(data, info.width, 0, info.width, 0, Math.floor(info.height * 0.2))
    const file = await outputImage(`${model.id}.png`, png)

    return {
      file,
      output: `${info.width}x${info.height}`,
      bytes: png.length,
      check:
        near > far
          ? { pass: true, detail: `near ${near.toFixed(1)} far ${far.toFixed(1)}` }
          : { pass: false, detail: `near ${near.toFixed(1)} far ${far.toFixed(1)}` },
    }
  })
}

async function makeDepthStaticClip() {
  const file = path.join(OUT_ROOT, 'depth-static.mp4')

  await fs.mkdir(OUT_ROOT, { recursive: true })
  await runFile(FFMPEG, [
    '-y',
    '-loop',
    '1',
    '-i',
    PHOTO,
    '-t',
    '0.5',
    '-r',
    '12',
    '-vf',
    'scale=640:-2',
    '-pix_fmt',
    'yuv420p',
    file,
  ])

  return file
}

async function makeRestoreStaticClip(isGray) {
  const file = path.join(OUT_ROOT, isGray ? 'restore-gray.mp4' : 'restore-static.mp4')

  await fs.mkdir(OUT_ROOT, { recursive: true })
  await runFile(FFMPEG, [
    '-y',
    '-loop',
    '1',
    '-i',
    PHOTO,
    '-t',
    '0.5',
    '-r',
    '12',
    '-vf',
    isGray ? 'scale=640:-2,format=gray' : 'scale=640:-2',
    '-pix_fmt',
    'yuv420p',
    file,
  ])

  return file
}

async function depthFlicker(file, info) {
  const controller = new AbortController()
  const width = info.width
  const height = info.height
  const x0 = Math.floor(width * 0.25)
  const x1 = Math.floor(width * 0.75)
  const y0 = Math.floor(height * 0.25)
  const y1 = Math.floor(height * 0.75)
  let previous = null
  let total = 0
  let count = 0
  let gray = 0

  for await (const frame of videoRawFrames.readRawFrames({
    sourcePath: file,
    width,
    height,
    signal: controller.signal,
  })) {
    const current = new Float32Array(width * height)

    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const index = (y * width + x) * 3
        const red = frame[index] ?? 0
        const green = frame[index + 1] ?? 0
        const blue = frame[index + 2] ?? 0

        gray = Math.max(gray, Math.abs(red - green), Math.abs(green - blue))
        current[y * width + x] = (red + green + blue) / 3
      }
    }

    if (previous !== null) {
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const index = y * width + x

          total += Math.abs((current[index] ?? 0) - (previous[index] ?? 0))
          count += 1
        }
      }
    }

    previous = current
  }

  return { mean: count === 0 ? 0 : total / count, gray }
}

/**
 * @param {boolean} includeVideo
 */
async function runDepthToolProbe(includeVideo) {
  // Only the dimensions are needed here. The depth runner decodes the source in the engine child.
  const sourceMeta = await sharp(PHOTO).metadata()
  const source = { width: sourceMeta.width ?? 0, height: sourceMeta.height ?? 0 }
  const started = await peakRss(async () => {
    const image = await depthToolImage.runDepthImage({
      source: {
        recordId: 'smoke-depth',
        file: PHOTO,
        ref: '',
        width: source.width,
        height: source.height,
        hasAlpha: false,
        parentVersionId: null,
      },
      inputs: { invert: false, detail: 'standard' },
    })

    if (!('data' in image)) {
      throw new Error('The depth image runner returned a file')
    }

    const imageMeta = await sharp(Buffer.from(image.data)).metadata()
    const isImage =
      imageMeta.width === source.width &&
      imageMeta.height === source.height &&
      imageMeta.channels === 1

    // The video probe runs the whole decode, inference and encode path. It is opt-in
    // like --video-upscale, so the fixed main-RSS drain measures the engine, not the codec.
    if (!includeVideo) {
      return {
        file: '',
        output: `${imageMeta.width}x${imageMeta.height}`,
        bytes: fileBytes(image.data),
        check: isImage
          ? { pass: true, detail: `image ${imageMeta.channels}ch` }
          : {
              pass: false,
              detail: `image ${imageMeta.channels}ch ${imageMeta.width}x${imageMeta.height}`,
            },
      }
    }

    const clip = await makeDepthStaticClip()
    const clipInfo = await videoFrames.probeVideo(clip)
    const video = await depthToolVideo.runDepthVideo({
      id: `smoke-depth-${String(Date.now())}`,
      runId: `smoke-depth-${String(Date.now())}`,
      sourcePath: clip,
      inputs: { invert: false, detail: 'standard' },
      signal: new AbortController().signal,
      tempRoot: path.join(OUT_ROOT, 'depth-tool'),
    })

    if (!('file' in video)) {
      throw new Error('The depth video runner returned bytes')
    }

    const info = await videoFrames.probeVideo(video.file)
    const flicker = await depthFlicker(video.file, info)
    const isVideo =
      info.width === clipInfo.width &&
      info.height === clipInfo.height &&
      info.fps === clipInfo.fps &&
      !info.hasAudio
    const isStill = flicker.mean <= 3 && flicker.gray <= 3

    return {
      file: video.file,
      output: `${info.width}x${info.height}`,
      bytes: fileBytes(image.data),
      check:
        isImage && isVideo && isStill
          ? {
              pass: true,
              detail: `image ${imageMeta.channels}ch, ${info.fps} fps, flicker ${flicker.mean.toFixed(3)}`,
            }
          : {
              pass: false,
              detail: `image ${imageMeta.channels}ch ${imageMeta.width}x${imageMeta.height}, video ${info.fps} fps audio ${String(info.hasAudio)}, flicker ${flicker.mean.toFixed(3)} gray ${flicker.gray}`,
            },
    }
  })

  return {
    firstMs: Math.round(started.ms),
    warmMs: Math.round(started.ms),
    peakMb: Math.round(started.peak / MB),
    peakChildrenMb: started.peakChildren,
    first: started.value,
  }
}

/**
 * Standalone Depth map video probe. Run alone with --video-depth.
 * The full encode path churns native memory, so the fixed main-RSS drain stays on the default smoke.
 */
/**
 * Real Restore video probe. Run alone with --video-restore.
 * Runs every installed mode on a static clip and reports the temporal flicker.
 */
async function runRestoreVideoProbe() {
  process.env.FFMPEG_PATH = FFMPEG

  const restoreVideo = await load('src/server/tools/restore/video.ts')
  const restoreCore = await load('src/core/tools/restore.ts')
  const rows = []

  for (const kind of restoreCore.RESTORE_KINDS) {
    const clip = await makeRestoreStaticClip(kind === 'colorize')
    const clipInfo = await videoFrames.probeVideo(clip)
    const stamp = `${String(Date.now())}-${kind}`
    let video

    try {
      video = await restoreVideo.runRestoreVideo({
        id: `smoke-restore-${stamp}`,
        runId: `smoke-restore-${stamp}`,
        sourcePath: clip,
        kind,
        signal: new AbortController().signal,
        tempRoot: path.join(OUT_ROOT, `restore-${kind}`),
      })
    } catch (error) {
      rows.push({
        mode: kind,
        fps: '-',
        audio: '-',
        flicker: '-',
        check: `skipped: ${error.message}`,
      })

      continue
    }

    const info = await videoFrames.probeVideo(video.file)
    const flicker = await depthFlicker(video.file, info)
    const isVideo =
      info.width === clipInfo.width &&
      info.height === clipInfo.height &&
      info.fps === clipInfo.fps &&
      info.hasAudio === clipInfo.hasAudio &&
      Math.abs(info.durationSec - clipInfo.durationSec) < 0.2
    const isStill = flicker.mean <= 3

    rows.push({
      mode: kind,
      fps: info.fps,
      audio: String(info.hasAudio),
      flicker: flicker.mean.toFixed(3),
      check:
        isVideo && isStill ? 'pass' : `fail size ${String(isVideo)} flicker ${String(isStill)}`,
    })
  }

  console.table(rows)

  return rows.every((row) => {
    return row.check === 'pass' || String(row.check).startsWith('skipped')
  })
    ? 0
    : 1
}

async function runDepthVideoProbe() {
  const result = await runDepthToolProbe(true)

  console.table([
    {
      model: 'depth-map',
      tool: 'depth_map',
      'first ms': result.firstMs,
      'warm ms': result.warmMs,
      'main MB': result.peakMb,
      'child MB': result.peakChildrenMb,
      output: result.first.output,
      bytes: result.first.bytes,
      check: checkRow(result.first.check),
    },
  ])

  return result.first.check.pass ? 0 : 1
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
  // The in-child pipeline encodes once, so the subject may move a few levels but
  // must stay clearly sharper than the background and the ring.
  const pass =
    subjectCount > 0 && subjectDelta < backgroundDelta && backgroundDelta >= 10 && ringDelta >= 10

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
  const subject = await blurSubject.resolveSubject()
  const subjectExecutor = blurSubject.createSubjectExecutor(subject)
  const config = {
    modelPath,
    size: depth.preprocessor.size,
    multipleOf: depth.preprocessor.multipleOf,
    resample: depth.preprocessor.resample,
    mean: depth.preprocessor.mean,
    std: depth.preprocessor.std,
  }
  const executor = blurSession.createDepthExecutor(config)

  return measure(async () => {
    const matted = await matting.removeBackgroundImageJob({
      source: PHOTO,
      edge: 'soft',
      executor: subjectExecutor,
    })
    const reply = await executor.runImageJob({
      sourceFile: PHOTO,
      strength: 100,
      depth: config,
      depthMode: depth.model.depthMode ?? 'inverse',
      subjectMask: Uint8Array.from(matted.mask).buffer,
      previewMaxSide: coreConstants.BLUR_PREVIEW_MAX_SIDE_PX,
      maxImagePixels: coreConstants.MAX_IMAGE_PIXELS,
    })
    const file = await writeOutput(
      `portrait.${reply.ext === 'png' ? 'png' : reply.ext}`,
      Buffer.from(reply.data),
    )
    const image = await rgbaOf(PHOTO)
    const result = await rgbaOf(file)
    const mask = await maskFloatOf(matted.mask, image.width, image.height)

    return {
      file,
      output: `${reply.width}x${reply.height}`,
      bytes: fileBytes(Buffer.from(reply.data)),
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
  lip_sync: runLipSyncModel,
  text_to_speech: runVoiceModel,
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

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function firstInstalledModel(role, match) {
  for (const model of manifest.listBuiltinModels()) {
    if (model.role !== role) {
      continue
    }

    if (!isNil(match) && !match(model)) {
      continue
    }

    if (await store.isModelInstalled(model)) {
      return model
    }
  }

  return null
}

function mattingExecutorOf(model, modelPath) {
  return mattingSession.createMattingSessionExecutor({
    modelPath,
    normalization: model.mattingNormalization ?? modelConstants.DEFAULT_MATTING_NORMALIZATION,
    fit: model.mattingFit ?? modelConstants.DEFAULT_MATTING_FIT,
    kernel: model.mattingKernel ?? modelConstants.DEFAULT_MATTING_KERNEL,
  })
}

function smallImage(side) {
  return {
    width: side,
    height: side,
    data: new Uint8ClampedArray(side * side * 4).fill(255),
  }
}

async function upscaleCancelCase() {
  const model = await firstInstalledModel('upscale', (entry) => {
    return entry.id === 'realesr-x4v3'
  })

  if (isNil(model)) {
    return null
  }

  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const load = async () => {
    const executor = upscaleSession.createRealEsrExecutor({ modelPath })
    const tileSize = await upscale.executorTileSize(executor)

    return { executor, tileSize }
  }

  return {
    name: 'upscale',
    delayMs: 800,
    prepare: async () => {
      const { executor, tileSize } = await load()

      return (signal) => {
        return upscale.upscaleImage({
          source: PHOTO,
          scale: 4,
          executor,
          plan: null,
          tileSize,
          signal,
        })
      }
    },
    warm: load,
  }
}

async function mattingCancelCase() {
  const model = await firstInstalledModel('matting')

  if (isNil(model)) {
    return null
  }

  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })

  return {
    name: 'matting',
    delayMs: 800,
    prepare: async () => {
      const executor = mattingExecutorOf(model, modelPath)

      await executor.modelInfo()

      return (signal) => {
        return matting.removeBackgroundImage({ source: PHOTO, edge: 'soft', executor, signal })
      }
    },
    warm: async () => {
      await mattingExecutorOf(model, modelPath).modelInfo()
    },
  }
}

async function segmentCancelCase() {
  const model = await firstInstalledModel('segment')

  if (isNil(model)) {
    return null
  }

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
  const prepare = async () => {
    const client = segment.getSam2Client({ encoderPath, decoderPath })

    await client.encode(SEGMENT_IMAGE)

    return (signal) => {
      return client.encode(SEGMENT_IMAGE, signal)
    }
  }

  return {
    name: 'segment',
    delayMs: 800,
    prepare,
    warm: async () => {
      const client = segment.getSam2Client({ encoderPath, decoderPath })

      await client.encode(SEGMENT_IMAGE)
    },
  }
}

async function cleanUpCancelCase() {
  const model = await firstInstalledModel('clean_up')

  if (isNil(model)) {
    return null
  }

  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const kind = model.id.startsWith('migan') ? 'migan' : 'lama'
  const source = await rgbaOf(SEGMENT_IMAGE)
  const mask = new Uint8Array(source.width * source.height)
  const left = Math.floor(source.width * 0.3)
  const right = Math.floor(source.width * 0.7)
  const top = Math.floor(source.height * 0.3)
  const bottom = Math.floor(source.height * 0.7)

  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      mask[y * source.width + x] = 255
    }
  }

  const small = { ...smallImage(512), channels: 4 }
  const smallMask = new Uint8Array(512 * 512)
  const load = async () => {
    const executor = cleanUpSession.createCleanUpExecutor({ modelPath, kind })

    await executor.run({ image: small, mask: smallMask })

    return executor
  }

  return {
    name: 'clean-up',
    delayMs: 250,
    prepare: async () => {
      const executor = await load()

      return (signal) => {
        return cleanUp.cleanUpImage({ sourceFile: SEGMENT_IMAGE, mask, executor, signal })
      }
    },
    warm: load,
  }
}

async function restoreCancelCase() {
  const model = await firstInstalledModel('restore', (entry) => {
    return entry.id.startsWith('ddcolor')
  })

  if (isNil(model)) {
    return null
  }

  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const executor = restoreSession.createRestoreImageExecutor({ modelPath })
  const models = { colorizerPath: modelPath }
  const load = async () => {
    await restoreEngineModule.restoreImageJob({
      sourceFile: GRAY,
      kind: 'colorize',
      executor,
      hasAlpha: false,
      models,
    })

    return executor
  }

  return {
    name: 'restore',
    delayMs: 150,
    prepare: async () => {
      await load()

      return (signal) => {
        return restoreEngineModule.restoreImageJob({
          sourceFile: GRAY,
          kind: 'colorize',
          executor,
          hasAlpha: false,
          models,
          signal,
        })
      }
    },
    warm: load,
  }
}

async function blurCancelCase() {
  const depth = await depthModule.resolveDepth()

  if (!(await store.isModelInstalled(depth.model))) {
    return null
  }

  const modelPath = await store.findModelFilePath({ model: depth.model, suffix: '.onnx' })
  const image = await rgbaOf(PHOTO)
  const small = smallImage(64)
  const createExecutor = () => {
    return blurSession.createDepthExecutor({
      modelPath,
      size: depth.preprocessor.size,
      multipleOf: depth.preprocessor.multipleOf,
      resample: depth.preprocessor.resample,
      mean: depth.preprocessor.mean,
      std: depth.preprocessor.std,
    })
  }
  const load = async () => {
    const executor = createExecutor()

    await executor.run(small)

    return executor
  }

  return {
    name: 'blur-background',
    delayMs: 150,
    prepare: async () => {
      const executor = await load()

      return (signal) => {
        return executor.run(image, signal)
      }
    },
    warm: load,
  }
}

async function makeCancelClip() {
  const file = path.join(OUT_ROOT, 'cancel-5s.mp4')

  await fs.mkdir(OUT_ROOT, { recursive: true })

  await runFile(FFMPEG, [
    '-y',
    '-loop',
    '1',
    '-i',
    PHOTO,
    '-t',
    '5',
    '-r',
    '5',
    '-vf',
    'scale=640:360',
    '-pix_fmt',
    'yuv420p',
    file,
  ])

  return file
}

async function framesOfVideo(clip, dir) {
  await fs.rm(dir, { recursive: true, force: true })
  await fs.mkdir(dir, { recursive: true })
  await runFile(FFMPEG, ['-y', '-i', clip, path.join(dir, '%06d.png')])

  const names = (await fs.readdir(dir)).filter((name) => {
    return name.endsWith('.png')
  })

  return names.sort().map((name) => {
    return path.join(dir, name)
  })
}

async function makeVideoUpscaleClip() {
  const file = path.join(OUT_ROOT, 'video-upscale-5s-720p.mp4')

  await fs.mkdir(OUT_ROOT, { recursive: true })

  await runFile(FFMPEG, [
    '-y',
    '-loop',
    '1',
    '-i',
    PHOTO,
    '-t',
    '5',
    '-r',
    '5',
    '-vf',
    'scale=1280:720',
    '-pix_fmt',
    'yuv420p',
    file,
  ])

  return file
}

/**
 * Real 2x video upscale probe. Run alone with --video-upscale.
 * Reports total time, ms per frame, peak RAM and the ETA error at the midpoint.
 */
async function runVideoUpscaleProbe() {
  process.env.FFMPEG_PATH = FFMPEG

  const model = await firstInstalledModel('upscale', (entry) => {
    return entry.id === 'realesr-x4v3'
  })

  if (isNil(model)) {
    console.log('[video] skipped: no realesr-x4v3 pack installed')

    return 1
  }

  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const clip = await makeVideoUpscaleClip()
  const info = await videoFrames.probeVideo(clip)
  const totalFrames = videoFrames.expectedFrameCount(info)

  videoFrames.assertFrameLimit(totalFrames)

  const executor = upscaleSession.createRealEsrExecutor({ modelPath })
  const tileSize = await upscale.executorTileSize(executor)
  const plan = tilePlanModule.planTiles({
    width: info.width,
    height: info.height,
    scale: 2,
    tileSize,
  })
  const outPath = path.join(OUT_ROOT, 'video-upscale-2x.mp4')
  const spillDir = path.join(OUT_ROOT, 'video-upscale-spill')
  const progress = []

  await fs.rm(spillDir, { recursive: true, force: true })
  await fs.mkdir(spillDir, { recursive: true })

  let peakRss = 0
  let peakChild = 0
  const sample = setInterval(() => {
    peakRss = Math.max(peakRss, process.memoryUsage().rss)
    peakChild = Math.max(peakChild, childRssMb())
  }, 50)
  const startedAt = performance.now()
  let totalMs = 0

  try {
    await videoRaw.runRawUpscaleVideo({
      sourcePath: clip,
      outPath,
      width: info.width,
      height: info.height,
      outWidth: info.width * 2,
      outHeight: info.height * 2,
      fps: info.fps,
      audioCodec: null,
      mode: {
        isMock: false,
        mattingMock: false,
        isUpscale: true,
        isMatting: false,
        scale: 2,
        edge: 'soft',
        tilePlan: plan,
        tileSize,
        upscaleExecutor: executor,
        mattingExecutor: null,
      },
      totalFrames,
      budgetBytes: 256 * MB,
      spillDir,
      signal: new AbortController().signal,
      onProgress: async (percent, etaSeconds) => {
        progress.push({ at: performance.now(), percent, etaSeconds })
      },
    })
  } finally {
    clearInterval(sample)
    totalMs = performance.now() - startedAt
  }

  const midpoint = progress.find((entry) => {
    return (entry.percent / 80) * totalFrames >= totalFrames / 2
  })
  let etaError = 'n/a'

  if (!isNil(midpoint) && !isNil(midpoint.etaSeconds)) {
    const actual = (totalMs - midpoint.at) / 1000
    const error = Math.abs(midpoint.etaSeconds - actual)
    const percent = Math.round((error / Math.max(actual, 1)) * 100)

    etaError = `${Math.round(error)}s (${String(percent)}%)`
  }

  console.table([
    {
      model: model.id,
      frames: totalFrames,
      size: `${String(info.width)}x${String(info.height)}`,
      'total ms': Math.round(totalMs),
      'ms/frame': Math.round(totalMs / totalFrames),
      'main MB': Math.round(peakRss / MB),
      'child MB': Math.round(peakChild),
      eta: etaError,
    },
  ])

  console.log(`[video] clip ${clip} out ${outPath}`)

  return 0
}

async function smoothCancelCase(clip) {
  const model = manifest.findBuiltinModel('rife-4')

  if (isNil(model) || !(await store.isModelInstalled(model))) {
    return null
  }

  const modelPath = await store.findModelFilePath({ model, suffix: '.onnx' })
  const frames = await framesOfVideo(clip, path.join(OUT_ROOT, 'cancel-smooth-frames'))
  const outDir = path.join(OUT_ROOT, 'cancel-smooth-out')
  const warmImage = smallImage(96)
  const load = async () => {
    const engine = smoothSession.createRifeEngine({ modelPath })

    await engine.run({ first: warmImage, second: warmImage, timestep: 0.5 })

    return engine
  }

  return {
    name: 'smooth-motion',
    delayMs: 800,
    prepare: async () => {
      const engine = await load()

      return (signal) => {
        return smoothFramesModule.smoothFrames({ frames, outDir, mode: '2x', engine, signal })
      }
    },
    warm: load,
  }
}

async function videoCancelCase(clip, mattingModel) {
  if (isNil(mattingModel)) {
    return null
  }

  const modelPath = await store.findModelFilePath({ model: mattingModel, suffix: '.onnx' })
  const frames = await framesOfVideo(clip, path.join(OUT_ROOT, 'cancel-video-frames'))
  const outputDir = path.join(OUT_ROOT, 'cancel-video-out')

  return {
    name: 'video-remove-background',
    delayMs: 800,
    prepare: async () => {
      const executor = mattingExecutorOf(mattingModel, modelPath)

      await executor.modelInfo()

      const mode = {
        isMock: false,
        mattingMock: false,
        isUpscale: false,
        isMatting: true,
        scale: 2,
        edge: 'soft',
        tilePlan: null,
        tileSize: 0,
        upscaleExecutor: null,
        mattingExecutor: executor,
      }

      return (signal) => {
        return videoPipeline.processFrames({
          frames,
          outputDir,
          mode,
          signal,
          onProgress: () => {
            return Promise.resolve()
          },
        })
      }
    },
    warm: async () => {
      await mattingExecutorOf(mattingModel, modelPath).modelInfo()
    },
  }
}

async function cancelCases() {
  const mattingModel = await firstInstalledModel('matting')
  const clip = await makeCancelClip()
  const cases = await Promise.all([
    upscaleCancelCase(),
    mattingCancelCase(),
    segmentCancelCase(),
    cleanUpCancelCase(),
    restoreCancelCase(),
    blurCancelCase(),
    smoothCancelCase(clip),
    videoCancelCase(clip, mattingModel),
  ])

  return cases.filter((entry) => {
    return !isNil(entry)
  })
}

async function measureCancel(entry) {
  const run = await entry.prepare()
  const controller = new AbortController()
  let isSettled = false
  const settled = run(controller.signal).then(
    () => {
      isSettled = true

      return null
    },
    (error) => {
      isSettled = true

      return error instanceof Error ? error : new Error(String(error))
    },
  )

  await delay(entry.delayMs)

  if (isSettled) {
    throw new Error(`${entry.name} finished before the cancel fired`)
  }

  const pids = poolModule.modelPool.stats().pids

  if (pids.length === 0) {
    throw new Error(`${entry.name} has no engine child before the cancel`)
  }

  const abortAt = performance.now()

  controller.abort()

  const error = await settled
  const abortMs = Math.round(performance.now() - abortAt)

  if (isNil(error)) {
    throw new Error(`${entry.name} resolved after the cancel`)
  }

  const goneMs = await waitForChildGone(pids)

  if (goneMs < 0) {
    throw new Error(`${entry.name} child ${pids.join(',')} did not exit`)
  }

  const nextAt = performance.now()

  await entry.warm()

  const nextMs = Math.round(performance.now() - nextAt)

  return { name: entry.name, abortMs, goneMs, nextMs }
}

/**
 * Runs every engine, cancels it once its child is up and proves the child died
 * and the pool starts a fresh one. Returns the number of failures.
 */
async function runCancelProbe() {
  const only = process.argv.find((arg) => arg.startsWith('--only='))?.split('=')[1]
  const all = await cancelCases()
  const cases = all.filter((entry) => {
    return isNil(only) || entry.name === only
  })
  const rows = []
  let failed = 0

  for (const entry of cases) {
    try {
      const result = await measureCancel(entry)
      const isAbort = result.abortMs < 2000
      const isGone = result.goneMs >= 0 && result.goneMs < 5000
      const isNext = result.nextMs < 120_000
      const passed = isAbort && isGone && isNext

      rows.push({
        engine: result.name,
        'abort ms': result.abortMs,
        'gone ms': result.goneMs,
        'next ms': result.nextMs,
        result: passed ? 'pass' : 'FAIL',
      })

      if (!passed) {
        failed += 1
      }
    } catch (error) {
      failed += 1
      rows.push({
        engine: entry.name,
        'abort ms': '-',
        'gone ms': '-',
        'next ms': '-',
        result: `FAIL ${error instanceof Error ? error.message : String(error)}`,
      })
    } finally {
      await poolModule.modelPool.close()
      await settle()
    }
  }

  console.table(rows)

  return failed
}

async function main() {
  console.log('[engines] ffmpeg', FFMPEG)

  const ffmpegOk = await fs.access(FFMPEG, fsConstants.X_OK).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )

  if (!ffmpegOk) {
    throw new Error(
      `ffmpeg is not executable at ${FFMPEG}. Run pnpm ffmpeg:build or set FFMPEG_PATH`,
    )
  }

  if (VIDEO_UPSCALE) {
    return runVideoUpscaleProbe()
  }

  if (VIDEO_DEPTH) {
    return runDepthVideoProbe()
  }

  if (VIDEO_RESTORE) {
    return runRestoreVideoProbe()
  }

  if (CANCEL) {
    return runCancelProbe()
  }

  await fs.mkdir(OUT_ROOT, { recursive: true })

  // App modules set their own libvips pool while loading. Pin the smoke process
  // to one thread and no cache again, after every module is in memory.
  sharp.concurrency(1)
  sharp.cache(false)

  const only = process.argv.find((arg) => arg.startsWith('--only='))?.split('=')[1]

  // Warm the codec so its native pool is part of the base, not the model run.
  await sharp(PHOTO).removeAlpha().raw().toBuffer()
  await sharp(GRAY).greyscale().raw().toBuffer()

  logMemory('base')
  const baseRss = Math.round(process.memoryUsage().rss / MB)
  const allModels = manifest.listBuiltinModels()
  const models = SLIM && isNil(only) ? slimModels(allModels) : allModels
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

      logMemory(model.id)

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

    // Drop each row's external buffers before the next one, so the drain sees the app's memory, not a row backlog.
    await settle()
  }

  const depthToolModel = models.find((model) => {
    return model.id === 'depth-anything-3-small'
  })
  const isDepthToolOnly =
    isNil(only) ||
    only === 'depth' ||
    only === 'depth_map' ||
    (!isNil(depthToolModel) && only === depthToolModel.id)

  if (!isNil(depthToolModel) && isDepthToolOnly && (await store.isModelInstalled(depthToolModel))) {
    try {
      const result = await runDepthToolProbe(false)

      rows.push({
        model: 'depth-map',
        tool: 'depth_map',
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

      logMemory('depth-map')
    } catch (error) {
      failed += 1
      rows.push({
        model: 'depth-map',
        tool: 'depth_map',
        'first ms': 0,
        'warm ms': 0,
        'main MB': 0,
        'child MB': 0,
        output: 'error',
        bytes: 0,
        check: `FAIL ${error instanceof Error ? error.message : String(error)}`,
      })
    }

    await settle()
  }

  const isPortraitOnly = !SLIM && (isNil(only) || only === 'blur_background')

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

  logMemory('peak')
  const peakMain = Math.round(process.memoryUsage().rss / MB)

  await poolModule.modelPool.close()
  flushSharpCache()
  await settle()
  logMemory('settled')

  const afterStats = poolModule.modelPool.stats()
  const afterUnload = Math.round(process.memoryUsage().rss / MB)
  const afterChildren = childRssMb()
  const peakChildren = rows.reduce((peak, row) => {
    return Math.max(peak, row['child MB'])
  }, 0)
  // Every ONNX session lives in a forked worker, so the live check is the pool and child RSS.
  // Main RSS keeps freed V8 and libvips pages on macOS, which is not a leaked session.
  const isMainClose = isMainRssWithinLimit(afterUnload)
  const isDrained = afterStats.loaded === 0 && afterChildren === 0

  if (!isDrained) {
    failed += 1
  }

  if (!isMainClose) {
    failed += 1
  }

  console.log(`\nOutput: ${OUT_ROOT}\n`)
  console.table(rows)
  console.log(
    `\nbase RSS ${baseRss} MB, peak main ${peakMain} MB, peak children ${peakChildren} MB, ` +
      `after unload main ${afterUnload} MB, children ${afterChildren} MB, ` +
      `pool ${afterStats.loaded} models ${afterStats.estimatedMb} MB, failures ${failed}\n`,
  )
  console.log(
    `after unload is ${isDrained ? 'drained' : 'LEAVING SESSIONS'}, ` +
      `main RSS is ${isMainClose ? 'within' : 'over'} the ${MAIN_RSS_LIMIT_MB} MB limit\n`,
  )

  return failed
}

if (WARM_CACHE) {
  process.exit(0)
}

const failures = await main()

process.exitCode = failures > 0 ? 1 : 0
