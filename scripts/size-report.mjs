#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { bundleDir, targetFromArgs } from './bundle-paths.mjs'
import { withExtractedArchive } from './lib/server-archive.mjs'

const MIB = 1024 * 1024
const TOP_LIMIT = 40
const BUDGET_RATIO = 1.05
const UNITS = { B: 1, KiB: 1024, MiB: MIB, GiB: 1024 * MIB }

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const BASELINE = path.join(ROOT, 'scripts', 'size-baseline.json')
const RUNTIME_ROOT = path.join(os.homedir(), '.unplatform-ai', 'runtime')
const args = process.argv.slice(2)

/**
 * Bytes of a file or directory tree, following every symlink.
 */
export async function pathSize(target) {
  const stat = await fs.stat(target).catch(() => null)
  if (!stat) return 0
  if (stat.isFile()) return stat.size

  let total = 0
  for (const entry of await fs.readdir(target)) {
    total += await pathSize(path.join(target, entry))
  }
  return total
}

/**
 * Bytes on disk, counting a link once and never following it.
 * This matches `du`: a dereferenced copy is the only reason a folder grows.
 */
export async function diskSize(target) {
  const stat = await fs.lstat(target).catch(() => null)
  if (!stat) return 0
  if (stat.isSymbolicLink() || stat.isFile()) return stat.size

  let total = 0
  for (const entry of await fs.readdir(target)) {
    total += await diskSize(path.join(target, entry))
  }
  return total
}

/**
 * First entry under `dir` whose name ends with `suffix`.
 */
async function findOne(dir, suffix) {
  const entries = await fs.readdir(dir).catch(() => [])
  const match = entries.find((entry) => entry.endsWith(suffix))
  return match ? path.join(dir, match) : null
}

/**
 * Bytes per top-level entry, each counted like `du`.
 */
async function topFolders(dir) {
  const entries = []
  for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    entries.push({ name: entry.name, bytes: await diskSize(path.join(dir, entry.name)) })
  }
  return entries.sort((a, b) => b.bytes - a.bytes)
}

/** Human size in MiB with one decimal. */
export function formatMiB(bytes) {
  return `${(bytes / MIB).toFixed(1)} MiB`
}

/**
 * True when the current size is above the baseline plus the budget ratio.
 */
export function overBudget(current, baseline) {
  return current > Math.floor(baseline * BUDGET_RATIO)
}

/**
 * True when a staged runtime holds no onnxruntime-node package.
 */
export function missingOnnxRuntime(parts) {
  return parts.runtimeTotal > 0 && parts.onnxRuntime === 0
}

/**
 * True when the app total fell more than ten percent below the baseline.
 */
export function appDropped(current, baseline) {
  return current < Math.floor(baseline * 0.9)
}

/** Immediate packages under node_modules, scopes and the pnpm store expanded. */
export async function topNodeModules(dir, limit = TOP_LIMIT) {
  const entries = []
  for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue
    const target = path.join(dir, entry.name)
    if (entry.name === '.pnpm' || entry.name.startsWith('@')) {
      for (const child of await fs.readdir(target, { withFileTypes: true }).catch(() => [])) {
        if (!child.isDirectory()) continue
        const childPath = path.join(target, child.name)
        const name = entry.name === '.pnpm' ? `.pnpm/${child.name}` : `${entry.name}/${child.name}`
        entries.push({ name, bytes: await pathSize(childPath) })
      }
      continue
    }
    entries.push({ name: entry.name, bytes: await pathSize(target) })
  }
  return entries.sort((a, b) => b.bytes - a.bytes).slice(0, limit)
}

/** Uncompressed size from `zstd -l`, zero when the frame stores no size. */
function listedSize(archive) {
  const output = execFileSync('zstd', ['-l', archive], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const row = output.split('\n').find((line) => /^\s*\d+\s+\d+\s/.test(line))
  if (!row) return 0
  const columns = row.trim().split(/\s+/)
  const value = Number(columns[4])
  const unit = columns[5]
  if (!Number.isFinite(value) || !Object.hasOwn(UNITS, unit)) return 0
  return Math.round(value * UNITS[unit])
}

/** Counts the decompressed stream when `zstd -l` has no size to read. */
function streamedSize(archive) {
  return new Promise((resolve) => {
    const child = spawn('zstd', ['-dc', archive], { stdio: ['ignore', 'pipe', 'ignore'] })
    let bytes = 0
    child.stdout.on('data', (chunk) => {
      bytes += chunk.length
    })
    child.once('close', (code) => {
      resolve(code === 0 ? bytes : 0)
    })
    child.once('error', () => {
      resolve(0)
    })
  })
}

/**
 * Extracted runtime folder size, or the inspected archive size when it has no folder yet.
 */
async function runtimeSize(params) {
  const { archive, runtimeDir, hasArchive, inspectedSize } = params
  const staged = await diskSize(runtimeDir)
  if (staged > 0) return staged
  if (inspectedSize > 0) return inspectedSize
  if (!hasArchive) return 0

  let listed = 0
  try {
    listed = listedSize(archive)
  } catch {
    // A streamed frame has no stored size, so count the decompressed bytes below.
  }
  if (listed > 0) return listed
  return streamedSize(archive)
}

/**
 * Measures the packed server when only the archive was shipped.
 * Returns a distinct error text when the archive cannot be read.
 */
async function inspectServerArchive(archive) {
  try {
    return await withExtractedArchive({
      archive,
      run: async (dir) => ({
        onnxRuntime: await diskSize(path.join(dir, 'node_modules', 'onnxruntime-node')),
        size: await diskSize(dir),
        breakdown: await topFolders(dir),
        top: await topNodeModules(path.join(dir, 'node_modules')),
        error: null,
      }),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    console.error(`[size-report] couldn't inspect ${path.basename(archive)}: ${message}`)

    return {
      onnxRuntime: 0,
      size: 0,
      breakdown: [],
      top: [],
      error: `couldn't inspect ${path.basename(archive)}: ${message}`,
    }
  }
}

async function readBaseline() {
  return JSON.parse(await fs.readFile(BASELINE, 'utf8'))
}

/**
 * True when scripts/size-baseline.json differs from the checked-in HEAD copy.
 */
function isBaselineUpdated() {
  try {
    execFileSync('git', ['diff', '--quiet', 'HEAD', '--', path.relative(ROOT, BASELINE)], {
      cwd: ROOT,
      stdio: 'ignore',
    })

    return false
  } catch {
    return true
  }
}

async function writeBaseline(report) {
  const baseline = {
    version: report.version,
    measured: new Date().toISOString().slice(0, 10),
    appTotal: report.parts.appTotal,
    runtimeTotal: report.parts.runtimeTotal,
    installTotal: report.parts.installTotal,
  }
  await fs.writeFile(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`)
}

export async function collect(params = {}) {
  const { root = ROOT, target, runtimeDir, env } = params
  const bundle = bundleDir({ root, target, env })
  const app = await findOne(path.join(bundle, 'macos'), '.app')
  if (!app) throw new Error(`No .app under ${path.relative(root, bundle)}/macos`)

  const macos = path.join(app, 'Contents', 'MacOS')
  const resources = path.join(app, 'Contents', 'Resources')
  const dmg = await findOne(path.join(bundle, 'dmg'), '.dmg')
  const archive = await findOne(path.join(bundle, 'macos'), '.app.tar.gz')
  const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version
  const serverArchive = path.join(resources, 'server.tar.zst')
  const serverDir = path.join(resources, 'server')
  const hasArchive = await fs.stat(serverArchive).then(
    () => true,
    () => false,
  )
  const serverPath = hasArchive ? serverArchive : serverDir
  const appTotal = await pathSize(app)
  const extracted = runtimeDir ?? path.join(RUNTIME_ROOT, version)
  const hasRuntime = await fs.access(extracted).then(
    () => true,
    () => false,
  )
  const hasServerDir = await fs.access(serverDir).then(
    () => true,
    () => false,
  )
  const source = hasRuntime ? extracted : hasServerDir ? serverDir : null
  const shipped = hasServerDir ? serverDir : source
  const inspected = shipped || !hasArchive ? null : await inspectServerArchive(serverArchive)
  const runtimeTotal = await runtimeSize({
    archive: serverArchive,
    runtimeDir: extracted,
    hasArchive,
    inspectedSize: inspected?.size ?? 0,
  })

  const parts = {
    serverBinary: await pathSize(path.join(macos, 'unplatform-ai-server')),
    shell: await pathSize(path.join(macos, 'unplatform-ai')),
    ffmpeg: await pathSize(path.join(macos, 'unplatform-ai-ffmpeg')),
    serverResources: await pathSize(serverPath),
    onnxRuntime: shipped
      ? await diskSize(path.join(shipped, 'node_modules', 'onnxruntime-node'))
      : (inspected?.onnxRuntime ?? 0),
    appTotal,
    runtimeTotal,
    installTotal: appTotal + runtimeTotal,
    dmg: dmg ? await pathSize(dmg) : 0,
    appTarGz: archive ? await pathSize(archive) : 0,
  }

  return {
    version,
    app: path.relative(root, app),
    parts,
    breakdown: source ? await topFolders(source) : (inspected?.breakdown ?? []),
    top: shipped
      ? await topNodeModules(path.join(shipped, 'node_modules'))
      : (inspected?.top ?? []),
    inspectError: inspected?.error ?? null,
  }
}

export async function main() {
  if (process.platform !== 'darwin') {
    console.log('[size-report] macOS only, skipped')
    return
  }

  const report = await collect({ target: targetFromArgs(args) })
  const lines = [`unplatform-ai ${report.version} size report`, '']

  const labels = [
    ['serverBinary', 'unplatform-ai-server'],
    ['shell', 'Contents/MacOS/unplatform-ai'],
    ['ffmpeg', 'unplatform-ai-ffmpeg'],
    ['serverResources', 'Resources/server.tar.zst'],
    ['appTotal', 'app total'],
    ['runtimeTotal', 'runtime extracted'],
    ['installTotal', 'install total'],
    ['dmg', 'DMG'],
    ['appTarGz', '.app.tar.gz'],
  ]
  for (const [key, label] of labels) {
    const bytes = report.parts[key]
    lines.push(`${label.padEnd(28)} ${bytes ? formatMiB(bytes) : 'n/a'}`)
  }

  lines.push('', `top ${TOP_LIMIT} node_modules entries`)
  for (const entry of report.top) {
    lines.push(`${entry.name.padEnd(48)} ${formatMiB(entry.bytes)}`)
  }

  if (report.breakdown.length > 0) {
    lines.push('', 'server components (counted once, like du)')
    for (const entry of report.breakdown) {
      lines.push(`${entry.name.padEnd(28)} ${formatMiB(entry.bytes)}`)
    }

    if (report.parts.onnxRuntime > 0) {
      lines.push(`${'onnxruntime'.padEnd(28)} ${formatMiB(report.parts.onnxRuntime)}`)
    }

    lines.push(
      '',
      'The archive stores one libonnxruntime and links the rest, so the extracted',
      'folder matches the listed size. A dereferenced copy is what pushes du past it.',
    )
  }

  if (args.includes('--write-baseline')) {
    await writeBaseline(report)
    lines.push('', `baseline written to ${path.relative(ROOT, BASELINE)}`)
  }

  if (args.includes('--check')) {
    const baseline = await readBaseline()
    const limit = Math.floor(baseline.installTotal * BUDGET_RATIO)
    lines.push(
      '',
      `budget install total ${formatMiB(report.parts.installTotal)}, ` +
        `baseline ${formatMiB(baseline.installTotal)}, limit ${formatMiB(limit)}`,
    )
    if (overBudget(report.parts.installTotal, baseline.installTotal)) {
      lines.push(`over budget by ${formatMiB(report.parts.installTotal - limit)}`)
    } else {
      lines.push('within budget')
    }

    if (report.inspectError) {
      lines.push(report.inspectError)
    } else if (missingOnnxRuntime(report.parts)) {
      lines.push('the staged runtime has no onnxruntime-node package')
    }

    if (appDropped(report.parts.appTotal, baseline.appTotal) && !isBaselineUpdated()) {
      const drop = formatMiB(baseline.appTotal - report.parts.appTotal)
      lines.push(`the app total dropped ${drop} under the baseline without a baseline update`)
    }
  }

  const text = `${lines.join('\n')}\n`
  process.stdout.write(text)

  const outIndex = args.indexOf('--out')
  if (outIndex !== -1) {
    await fs.writeFile(args[outIndex + 1], text)
  }

  if (args.includes('--check')) {
    const baseline = await readBaseline()
    const over = overBudget(report.parts.installTotal, baseline.installTotal)
    const missing = !report.inspectError && missingOnnxRuntime(report.parts)
    const dropped = appDropped(report.parts.appTotal, baseline.appTotal) && !isBaselineUpdated()

    if (over || missing || report.inspectError || dropped) {
      process.exit(1)
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
