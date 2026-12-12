#!/usr/bin/env node
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { WINDOWS_RUNTIME_FILES } from '../src/server/tools/onnx/windows-runtime-files.mjs'
import { unpackArchive } from './lib/server-archive.mjs'

const ROOT = path.join(import.meta.dirname, '..')
const ARCHIVE = path.join(ROOT, 'src-tauri', 'resources', 'server-archive', 'server.tar.zst')
const RUNTIME_NAME = 'onnxruntime.dll'

/**
 * Regular runtime files under `dir`, counting shared hard links once.
 * Symlinks are skipped so a Windows junction cannot hide a duplicate.
 */
export async function countPhysicalRuntimes(params) {
  const { dir, name } = params
  const identities = new Set()
  let entries = 0

  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const target = path.join(current, entry.name)

      if (entry.isSymbolicLink()) {
        continue
      }

      if (entry.isDirectory()) {
        await walk(target)
        continue
      }

      if (entry.name !== name) {
        continue
      }

      entries += 1

      const stats = await fs.lstat(target)

      identities.add(`${String(stats.dev)}:${String(stats.ino)}`)
    }
  }

  await walk(dir)

  return { entries, physical: identities.size }
}

/**
 * Requires the Windows runtime DLLs beside every extracted binding.
 * Hard links count as real files. A symlink or junction is rejected.
 */
export async function assertRuntimesBesideBindings(dir) {
  let bindings = 0

  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const target = path.join(current, entry.name)

      if (entry.isSymbolicLink()) {
        continue
      }

      if (entry.isDirectory()) {
        await walk(target)
        continue
      }

      if (entry.name !== 'onnxruntime_binding.node') {
        continue
      }

      bindings += 1

      for (const name of WINDOWS_RUNTIME_FILES) {
        const stats = await fs.lstat(path.join(path.dirname(target), name)).catch(() => null)

        if (stats?.isFile()) {
          continue
        }

        throw new Error(
          `Missing ${name} beside ${path.relative(dir, target)} in the staged archive`,
        )
      }
    }
  }

  await walk(dir)

  return bindings
}

/**
 * Unpacks the staged server archive and requires one physical runtime dll.
 * Throws with the counts when a duplicate copy would ship twice.
 */
export async function assertStagedRuntime(archive = ARCHIVE) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'staged-onnxruntime-'))

  try {
    await unpackArchive(archive, dir)

    const result = await countPhysicalRuntimes({ dir, name: RUNTIME_NAME })

    if (result.entries === 0 || result.physical !== 1) {
      throw new Error(
        `Expected one ${RUNTIME_NAME} in the staged archive, found ${String(result.entries)} entries sharing ${String(result.physical)} files`,
      )
    }

    const bindings = await assertRuntimesBesideBindings(dir)

    if (bindings === 0) {
      throw new Error('Expected at least one onnxruntime_binding.node in the staged archive')
    }

    console.log(`[staged-onnxruntime] ${String(bindings)} bindings carry the Windows runtime DLLs`)

    console.log(
      `[staged-onnxruntime] ${RUNTIME_NAME} ${String(result.entries)} entries, ${String(result.physical)} file`,
    )

    return result
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  assertStagedRuntime().catch((error) => {
    console.error(`[staged-onnxruntime] ${error.message}`)
    process.exit(1)
  })
}
