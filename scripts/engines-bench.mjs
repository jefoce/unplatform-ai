import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

import { createJiti } from 'jiti'
import { isNil } from 'lodash-es'
import * as ort from 'onnxruntime-node'

const ROOT = new URL('..', import.meta.url).pathname
// Same store the app uses: STORAGE_ROOT override, else the default data folder.
const STORAGE_ROOT =
  process.env.STORAGE_ROOT?.trim() || path.join(process.env.HOME ?? '', '.unplatform-ai')
const CACHE_DIR = path.join(STORAGE_ROOT, '.cache', 'coreml')
const DEFAULT_INFERENCES = 10
const COREML_FLAG_ENABLE_ON_SUBGRAPH = 0x002
const COREML_FLAG_CREATE_MLPROGRAM = 0x010

const SIDE_BY_ROLE = {
  matting: 1024,
  upscale: 256,
  segment: 1024,
  restore: 512,
  clean_up: 512,
  depth: 518,
  smooth: 256,
  face_detect: 640,
}

const args = parseArgs(process.argv.slice(2))
const inferences = args.inferences ?? DEFAULT_INFERENCES
const jiti = createJiti(import.meta.url, {
  alias: {
    '@': path.join(ROOT, 'src'),
    'server-only': path.join(ROOT, 'tests/stubs/empty.ts'),
  },
})

async function load(relative) {
  return jiti.import(path.join(ROOT, relative))
}

function parseArgs(argv) {
  const parsed = { models: [], configs: [], inferences: null, json: null, help: false }

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]

    if (argument === '--help') {
      parsed.help = true
    } else if (argument === '--model') {
      parsed.models.push(argv[++index])
    } else if (argument === '--config') {
      parsed.configs.push(argv[++index])
    } else if (argument === '--inferences') {
      parsed.inferences = Number(argv[++index])
    } else if (argument === '--json') {
      parsed.json = argv[++index]
    } else {
      throw new Error(`Unknown argument: ${argument}`)
    }
  }

  return parsed
}

function usage() {
  console.log(`Usage: node scripts/engines-bench.mjs [options]

  --model <id>          Only bench this model id. Repeatable.
  --config <name>       Only bench this config. Repeatable.
  --inferences <n>      Timed runs after the first. Default 10.
  --json <path>         Write the result table as JSON.
  --help                Show this help.

Configs: ${allConfigs()
    .map((config) => config.name)
    .join(', ')}`)
}

function cpuConfig(name, threads) {
  return {
    name,
    executionProviders: ['cpu'],
    sessionOptions: { intraOpNumThreads: threads, interOpNumThreads: 1 },
  }
}

function allConfigs() {
  const cpus = os.cpus().length

  return [
    cpuConfig('cpu-1', 1),
    cpuConfig('cpu-half', Math.max(1, Math.floor(cpus / 2))),
    cpuConfig('cpu-all', cpus),
    {
      name: 'coreml',
      executionProviders: [{ name: 'coreml' }, 'cpu'],
      sessionOptions: {},
    },
    {
      name: 'coreml-mlprogram',
      executionProviders: [
        {
          name: 'coreml',
          coreMlFlags: COREML_FLAG_CREATE_MLPROGRAM | COREML_FLAG_ENABLE_ON_SUBGRAPH,
          ModelCacheDirectory: path.join(CACHE_DIR, 'mlprogram'),
        },
        'cpu',
      ],
      sessionOptions: {},
    },
  ]
}

function configsForPlatform() {
  const backends = new Set(ort.listSupportedBackends().map((backend) => backend.name))
  const configs = allConfigs().filter((config) => {
    if (config.name.startsWith('coreml')) {
      return backends.has('coreml')
    }

    return true
  })

  if (args.configs.length === 0) {
    return configs
  }

  return configs.filter((config) => args.configs.includes(config.name))
}

const FIXED_SHAPES = {
  input_labels: [1, 1, 1],
  input_points: [1, 1, 1, 2],
  input_boxes: [1, 1, 4],
}

function dimsFor(meta, side) {
  const fixed = FIXED_SHAPES[meta.name]

  if (fixed !== undefined) {
    return fixed
  }

  // Depth Anything 3 takes (batch, num_images, 3, height, width).
  if (meta.name === 'pixel_values' && meta.shape.length === 5) {
    return [1, 1, 3, side, side]
  }

  return meta.shape.map((dim, index) => {
    if (typeof dim === 'number' && dim > 0) {
      return dim
    }

    if (index === 0) {
      return 1
    }

    if (index === 1) {
      return 3
    }

    return side
  })
}

function tensorOf(meta, dims) {
  const size = product(dims)

  if (meta.type === 'uint8') {
    return new ort.Tensor('uint8', new Uint8Array(size), dims)
  }

  if (meta.type === 'int64') {
    return new ort.Tensor('int64', new BigInt64Array(size), dims)
  }

  if (meta.type === 'float32') {
    return new ort.Tensor('float32', new Float32Array(size), dims)
  }

  throw new Error(`Input ${meta.name} is ${meta.type}, which is not benchmarked`)
}

function inputTensors(session, model) {
  const side = SIDE_BY_ROLE[model.role] ?? 256
  const feeds = {}

  for (const meta of session.inputMetadata) {
    if (!meta.isTensor) {
      throw new Error(`Input ${meta.name} is not a tensor`)
    }

    const dims = dimsFor(meta, side)

    feeds[meta.name] = tensorOf(meta, dims)
  }

  return feeds
}

function product(dims) {
  return dims.reduce((total, dim) => total * dim, 1)
}

async function timeRun(session, feeds, count) {
  const started = performance.now()

  await session.run(feeds)

  const firstMs = performance.now() - started
  const samples = []

  for (let index = 0; index < count; index += 1) {
    const sampleStart = performance.now()

    await session.run(feeds)

    samples.push(performance.now() - sampleStart)
  }

  const meanMs = samples.reduce((total, ms) => total + ms, 0) / Math.max(1, samples.length)

  return { firstMs, meanMs }
}

async function benchFile(params) {
  const { file, model, config } = params

  const createStart = performance.now()
  const session = await ort.InferenceSession.create(file, {
    executionProviders: config.executionProviders,
    graphOptimizationLevel: 'all',
    ...config.sessionOptions,
  })
  const createMs = performance.now() - createStart

  try {
    const feeds = inputTensors(session, model)
    const shape = Object.values(feeds)[0]?.dims ?? []
    const { firstMs, meanMs } = await timeRun(session, feeds, inferences)

    return {
      model: model.id,
      file: path.relative(ROOT, file),
      config: config.name,
      shape,
      createMs: Math.round(createMs),
      firstMs: Math.round(firstMs),
      meanMs: Math.round(meanMs),
    }
  } finally {
    await session.release?.()
  }
}

async function modelFiles(model) {
  const dir = store.modelDir(model)
  const names = await fs.readdir(dir).catch(() => [])
  const files = names.filter((name) => name.endsWith('.onnx')).sort()

  return files.map((name) => path.join(dir, name))
}

async function main() {
  if (args.help) {
    usage()

    return
  }

  const [{ BUILTIN_MODELS }, configs] = await Promise.all([
    load('src/core/models/builtin-models.ts'),
    Promise.resolve(configsForPlatform()),
  ])
  const candidates = BUILTIN_MODELS.filter((model) => {
    if (args.models.length > 0) {
      return args.models.includes(model.id)
    }

    return true
  })
  const rows = []

  for (const model of candidates) {
    if (!(await store.isModelInstalled(model))) {
      continue
    }

    for (const file of await modelFiles(model)) {
      for (const config of configs) {
        process.stderr.write(`[engines-bench] ${model.id}/${path.basename(file)} ${config.name}\n`)

        try {
          rows.push(await benchFile({ file, model, config }))
        } catch (error) {
          rows.push({
            model: model.id,
            file: path.relative(ROOT, file),
            config: config.name,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    }
  }

  console.table(rows)

  if (!isNil(args.json)) {
    await fs.writeFile(path.resolve(args.json), JSON.stringify(rows, null, 2))
  }
}

const store = await load('src/server/models/store.ts')

await main()
