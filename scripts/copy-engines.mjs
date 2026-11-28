#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { collapseVersionedDylib } from './lib/onnxruntime-dylib.mjs'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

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

  await copyOnnxRuntime(standalone)

  return copyWorkerModules(source, target)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const count = await copyEngines()

  console.log(`[copy-engines] copied ${count} worker modules to .next/standalone/engines`)
}
