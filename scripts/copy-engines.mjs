#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { enginePackageNames } from './check-engine-imports.mjs'
import { collapseVersionedDylib } from './lib/onnxruntime-dylib.mjs'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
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

/**
 * True when a platform package name matches the build target.
 */
function isTargetPlatform(name) {
  if (!isPlatformNamed(name)) {
    return false
  }

  const tokens = name.split('-')

  if (!tokens.includes(process.arch)) {
    return false
  }

  if (process.platform === 'linux') {
    return tokens.includes('linux') || tokens.includes('linuxmusl')
  }

  return tokens.includes(process.platform)
}

/**
 * Skips the onnxruntime platform directories that do not match the build target.
 */
function targetOnlyFilter(packageDir) {
  return (source) => {
    const parts = path.relative(packageDir, source).split(path.sep)

    if (parts[0] !== 'bin' || !parts[1]?.startsWith('napi-')) {
      return true
    }

    if (parts[2] && parts[2] !== process.platform) {
      return false
    }

    return !parts[3] || parts[3] === process.arch
  }
}

async function exists(target) {
  return fs.access(target).then(
    () => true,
    () => false,
  )
}

/**
 * Copies one bare engine package and its runtime dependencies.
 * Optional dependencies are kept only for the build target.
 */
async function copyPackageTree(params) {
  const { root, standalone, name, seen } = params

  if (seen.has(name)) {
    return
  }

  seen.add(name)

  const source = path.join(root, 'node_modules', name)
  const target = path.join(standalone, 'node_modules', name)
  const isInstalled = await exists(source)

  if (!isInstalled) {
    throw new Error(`Engine package ${name} is missing from node_modules. Run pnpm install.`)
  }

  if (!(await exists(target))) {
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.cp(source, target, {
      recursive: true,
      dereference: true,
      filter: targetOnlyFilter(source),
    })
  }

  const manifest = JSON.parse(await fs.readFile(path.join(source, 'package.json'), 'utf8'))

  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    await copyPackageTree({ root, standalone, name: dependency, seen })
  }

  for (const optional of Object.keys(manifest.optionalDependencies ?? {})) {
    if (isTargetPlatform(optional)) {
      await copyPackageTree({ root, standalone, name: optional, seen })
    }
  }
}

/**
 * Drops @img native packages that belong to another platform.
 */
async function pruneImagePackages(standalone) {
  const img = path.join(standalone, 'node_modules', '@img')
  const names = await fs.readdir(img).catch(() => [])

  for (const name of names) {
    if (!isPlatformNamed(name) || isTargetPlatform(name)) {
      continue
    }

    await fs.rm(path.join(img, name), { recursive: true, force: true })
  }
}

/**
 * Copies every bare package the engine modules import into the standalone server.
 */
async function copyEnginePackages(standalone, root) {
  const seen = new Set()

  for (const name of enginePackageNames(root)) {
    await copyPackageTree({ root, standalone, name, seen })
  }

  await pruneImagePackages(standalone)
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
async function copyOnnxRuntime(standalone) {
  const root = path.join(standalone, 'node_modules', 'onnxruntime-node')
  const isPacked = await fs.access(path.join(root, 'dist', 'index.js')).then(
    () => true,
    () => false,
  )

  if (!isPacked) {
    return
  }

  const source = path.join(
    ROOT,
    'node_modules',
    'onnxruntime-node',
    'bin',
    'napi-v6',
    process.platform,
    process.arch,
  )
  const isSource = await fs.access(source).then(
    () => true,
    () => false,
  )

  if (!isSource) {
    return
  }

  const target = path.join(root, 'bin', 'napi-v6', process.platform, process.arch)
  const isTarget = await fs.readdir(target).then(
    (names) => {
      return names.some((name) => {
        return name.startsWith('libonnxruntime') || name.endsWith('.dll')
      })
    },
    () => false,
  )

  if (isTarget) {
    await collapseVersionedDylib(target)
    return
  }

  await fs.rm(target, { recursive: true, force: true })
  await fs.mkdir(target, { recursive: true })
  await fs.cp(source, target, { recursive: true, dereference: true })
  await collapseVersionedDylib(target)
}

/**
 * Copies the engine worker modules into the standalone server root.
 * The built server resolves them under engines/ beside server.js.
 */
export async function copyEngines(root = ROOT) {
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
  const target = path.join(standalone, 'engines')

  await fs.rm(target, { recursive: true, force: true })
  await fs.mkdir(target, { recursive: true })

  await copyEnginePackages(standalone, root)
  await copyOnnxRuntime(standalone)

  return copyWorkerModules(source, target)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const count = await copyEngines()

  console.log(`[copy-engines] copied ${count} worker modules to .next/standalone/engines`)
}
