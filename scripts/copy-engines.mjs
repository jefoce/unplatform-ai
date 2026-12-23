#!/usr/bin/env node
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { familySync } from 'detect-libc'

import { enginePackageNames } from './check-engine-imports.mjs'
import { WINDOWS_RUNTIME_FILES } from '../src/server/tools/onnx/windows-runtime-files.mjs'
import { collapseVersionedDylib } from './lib/onnxruntime-dylib.mjs'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

/**
 * @typedef {{ platform: string, arch: string, libc: 'glibc' | 'musl' | null }} EngineTarget
 */
const PLATFORM_TOKENS = new Set([
  'aix',
  'android',
  'darwin',
  'freebsd',
  'linux',
  'linuxmusl',
  'openbsd',
  'sunos',
  'win32',
])

/**
 * True when a package name carries an operating system token.
 */
function isPlatformNamed(name) {
  return name.split('-').some((token) => {
    return PLATFORM_TOKENS.has(token)
  })
}

const TRIPLE_ARCH = { aarch64: 'arm64', x86_64: 'x64' }
const TRIPLE_PLATFORM = { darwin: 'darwin', linux: 'linux', windows: 'win32' }

/**
 * Build target from a Rust triple, with the libc for Linux.
 * @param {string} triple
 * @returns {EngineTarget}
 */
export function engineTargetFromTriple(triple) {
  const parts = triple.split('-')
  const [archToken, , system] = parts
  const arch = TRIPLE_ARCH[archToken]
  const platform = TRIPLE_PLATFORM[system]

  if (!arch || !platform) {
    throw new Error(`Unsupported engine target ${triple}`)
  }

  let libc = null

  if (platform === 'linux') {
    libc = parts.includes('musl') ? 'musl' : 'glibc'
  }

  return { platform, arch, libc }
}

/**
 * Build target for the running host, with the libc detect-libc reports.
 * @returns {EngineTarget}
 */
export function hostEngineTarget() {
  if (process.platform !== 'linux') {
    return { platform: process.platform, arch: process.arch, libc: null }
  }

  return {
    platform: process.platform,
    arch: process.arch,
    libc: familySync() === 'musl' ? 'musl' : 'glibc',
  }
}

/**
 * Readable target for error messages, such as `linux-x64-gnu`.
 * @param {EngineTarget} target
 */
function targetLabel(target) {
  const parts = [target.platform, target.arch]

  if (target.libc === 'musl') {
    parts.push('musl')
  }

  if (target.libc === 'glibc') {
    parts.push('gnu')
  }

  return parts.join('-')
}

/**
 * True when a platform package name matches the target OS, arch and libc.
 * @param {string} name
 * @param {EngineTarget} target
 */
function isTargetPlatform(name, target) {
  if (!isPlatformNamed(name)) {
    return false
  }

  const tokens = name.split('-')

  if (!tokens.includes(target.arch)) {
    return false
  }

  if (target.platform === 'linux') {
    return target.libc === 'musl' ? tokens.includes('linuxmusl') : tokens.includes('linux')
  }

  return tokens.includes(target.platform)
}

/**
 * Skips the onnxruntime platform directories that do not match the build target.
 */
function targetOnlyFilter(packageDir, target) {
  return (source) => {
    const parts = path.relative(packageDir, source).split(path.sep)

    if (parts[0] !== 'bin' || !parts[1]?.startsWith('napi-')) {
      return true
    }

    if (parts[2] && parts[2] !== target.platform) {
      return false
    }

    return !parts[3] || parts[3] === target.arch
  }
}

async function exists(target) {
  return fs.access(target).then(
    () => true,
    () => false,
  )
}

/**
 * Resolves a dependency from the requiring package the way Node walks node_modules.
 * Falls back to the pnpm virtual store for an isolated layout.
 */
async function resolvePackageDir(params) {
  const { parentDir, name, root } = params
  const requireFromParent = createRequire(path.join(parentDir, 'package.json'))

  try {
    return path.dirname(requireFromParent.resolve(`${name}/package.json`))
  } catch {
    // A package with an exports map can hide package.json from resolution.
  }

  const walked = await findInNodeModules(parentDir, name)

  if (walked) {
    return walked
  }

  return findInPnpmStore(root, name)
}

/**
 * First `node_modules/<name>` walking up from a directory, the way Node does.
 */
async function findInNodeModules(startDir, name) {
  let dir = startDir

  while (true) {
    const candidate = path.join(dir, 'node_modules', name)

    if (await exists(candidate)) {
      return candidate
    }

    const parent = path.dirname(dir)

    if (parent === dir) {
      return null
    }

    dir = parent
  }
}

/**
 * Package under the pnpm virtual store, for an isolated layout.
 */
async function findInPnpmStore(root, name) {
  const store = path.join(root, 'node_modules', '.pnpm')
  const prefix = `${name.replace('/', '+')}@`
  const entries = await fs.readdir(store).catch(() => [])

  for (const entry of entries) {
    if (!entry.startsWith(prefix)) {
      continue
    }

    const candidate = path.join(store, entry, 'node_modules', name)

    if (await exists(candidate)) {
      return candidate
    }
  }

  return null
}

/**
 * Copies one bare engine package and its runtime dependencies.
 * Target packages must be installed, other platform optionals are skipped.
 */
async function copyPackageTree(params) {
  const { root, standalone, name, seen, target, parentDir } = params

  if (seen.has(name)) {
    return
  }

  seen.add(name)

  const source = await resolvePackageDir({ parentDir, name, root })
  const destination = path.join(standalone, 'node_modules', name)

  if (!source) {
    throw new Error(
      `Engine package ${name} is missing from node_modules for target ${targetLabel(target)}. Run pnpm install.`,
    )
  }

  await fs.rm(destination, { recursive: true, force: true })
  await fs.mkdir(path.dirname(destination), { recursive: true })
  await fs.cp(source, destination, {
    recursive: true,
    dereference: true,
    filter: targetOnlyFilter(source, target),
  })

  const manifest = JSON.parse(await fs.readFile(path.join(source, 'package.json'), 'utf8'))

  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    await copyPackageTree({ root, standalone, name: dependency, seen, target, parentDir: source })
  }

  for (const optional of Object.keys(manifest.optionalDependencies ?? {})) {
    if (isTargetPlatform(optional, target)) {
      await copyPackageTree({ root, standalone, name: optional, seen, target, parentDir: source })
    }
  }
}

/**
 * Drops @img native packages that belong to another platform.
 */
async function pruneImagePackages(standalone, target) {
  const img = path.join(standalone, 'node_modules', '@img')
  const names = await fs.readdir(img).catch(() => [])

  for (const name of names) {
    if (!isPlatformNamed(name) || isTargetPlatform(name, target)) {
      continue
    }

    await fs.rm(path.join(img, name), { recursive: true, force: true })
  }
}

/**
 * Copies every bare package the engine modules import into the standalone server.
 */
async function copyEnginePackages(standalone, root, target) {
  const seen = new Set()

  for (const name of enginePackageNames(root)) {
    await copyPackageTree({ root, standalone, name, seen, target, parentDir: root })
  }

  await pruneImagePackages(standalone, target)
}

async function copyWorkerModules(source, target) {
  const entries = await fs.readdir(source, { withFileTypes: true })
  let count = 0

  for (const entry of entries) {
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)

    if (entry.isDirectory()) {
      await fs.mkdir(to, { recursive: true })
      count += await copyWorkerModules(from, to)
      continue
    }

    if (!entry.name.endsWith('.mjs')) {
      continue
    }

    await fs.copyFile(from, to)
    count += 1
  }

  return count
}

/**
 * Copies the onnxruntime native library beside the traced binding.
 * Next traces the .node file but not the shared library it loads.
 */
async function copyOnnxRuntime(standalone, root, target) {
  const packageRoot = path.join(standalone, 'node_modules', 'onnxruntime-node')
  const isPacked = await fs.access(path.join(packageRoot, 'dist', 'index.js')).then(
    () => true,
    () => false,
  )

  if (!isPacked) {
    return
  }

  const relative = path.join('bin', 'napi-v6', target.platform, target.arch)
  const source = path.join(root, 'node_modules', 'onnxruntime-node', relative)
  const isSource = await fs.access(source).then(
    () => true,
    () => false,
  )

  if (!isSource) {
    throw new Error(
      `onnxruntime-node is missing its ${targetLabel(target)} binary at ${source}. Run pnpm install.`,
    )
  }

  const destination = path.join(packageRoot, relative)
  const isTarget = await fs.readdir(destination).then(
    (names) => {
      if (target.platform === 'win32') {
        return WINDOWS_RUNTIME_FILES.every((name) => names.includes(name))
      }

      return names.some((name) => name.startsWith('libonnxruntime'))
    },
    () => false,
  )

  if (isTarget) {
    await collapseVersionedDylib(destination, target)
    return
  }

  await fs.rm(destination, { recursive: true, force: true })
  await fs.mkdir(destination, { recursive: true })
  await fs.cp(source, destination, { recursive: true, dereference: true })
  await collapseVersionedDylib(destination, target)
}

/**
 * Copies engine modules into the standalone server root, beside server.js.
 * @param {string} [root]
 * @param {EngineTarget} [target]
 */
export async function copyEngines(root = ROOT, target = hostEngineTarget()) {
  const standalone = path.join(root, '.next/standalone')
  const entry = path.join(standalone, 'server.js')
  const isBuilt = await fs.access(entry).then(
    () => true,
    () => false,
  )

  if (!isBuilt) {
    throw new Error(`Missing ${entry}. Run next build first.`)
  }

  const source = path.join(root, 'src/server/tools')
  const enginesDir = path.join(standalone, 'engines')

  await fs.rm(enginesDir, { recursive: true, force: true })
  await fs.mkdir(enginesDir, { recursive: true })

  await copyEnginePackages(standalone, root, target)
  await copyOnnxRuntime(standalone, root, target)

  return copyWorkerModules(source, enginesDir)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const count = await copyEngines()

  console.log(`[copy-engines] copied ${count} worker modules to .next/standalone/engines`)
}
