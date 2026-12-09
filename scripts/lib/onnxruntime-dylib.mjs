import fs from 'node:fs/promises'
import path from 'node:path'

import { WINDOWS_RUNTIME_FILES } from '../../src/server/tools/onnx/windows-runtime-files.mjs'

const VERSIONED = /^(libonnxruntime\.\d+)\.\d+\.\d+\.dylib$/
const PACKAGE = 'onnxruntime-node'
const HASHED_PREFIX = `${PACKAGE}-`

/**
 * Build target of a staged binding. Windows rules follow this, never the host.
 * @typedef {{ platform: string, arch: string }} BuildTarget
 */

/**
 * pnpm unpacks the versioned dylib symlink as a second full copy. The binding
 * loads the plain name, so the versioned name becomes a link to the real file.
 * Windows denies file symlinks by default, so the win32 target gets a hard link.
 *
 * @param {string} dir
 * @param {BuildTarget} target
 */
export async function collapseVersionedDylib(dir, target) {
  const isWindows = target.platform === 'win32'
  const names = await fs.readdir(dir).catch(() => [])
  for (const name of names) {
    const match = name.match(VERSIONED)
    if (!match) continue

    const alias = `${match[1]}.dylib`
    if (!names.includes(alias)) continue

    const [versioned, plain] = await Promise.all(
      [name, alias].map((file) => fs.stat(path.join(dir, file))),
    )

    if (versioned.size !== plain.size) continue

    await fs.rm(path.join(dir, name), { force: true })

    if (isWindows) {
      await fs.link(path.join(dir, alias), path.join(dir, name))
      continue
    }

    await fs.symlink(alias, path.join(dir, name))
  }
}

/**
 * Replaces `destination` with a hard-linked mirror of `source`.
 * The packer follows a Windows junction and stores a second full copy, so
 * every file shares one inode instead. Only the win32 target takes this path.
 *
 * @param {{ source: string, destination: string, target: BuildTarget }} params
 */
async function hardLinkTree(params) {
  const { source, destination, target } = params
  await fs.rm(destination, { recursive: true, force: true })
  await fs.mkdir(destination, { recursive: true })

  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name)
    const to = path.join(destination, entry.name)

    if (entry.isDirectory()) {
      await hardLinkTree({ source: from, destination: to, target })
      continue
    }

    await fs.link(from, to)
  }
}

/**
 * Copies every Windows runtime DLL missing beside a staged binding.
 * Hard links count as real files. A symlink or junction is replaced.
 *
 * @param {{ packageRoot: string, binRelative: string, sourceBin: string, target: BuildTarget }} params
 */
export async function ensureWindowsRuntime(params) {
  const { packageRoot, binRelative, sourceBin, target } = params

  if (target.platform !== 'win32') return

  const bin = path.join(packageRoot, binRelative)

  const hasBinding = await fs.access(path.join(bin, 'onnxruntime_binding.node')).then(
    () => true,
    () => false,
  )

  if (!hasBinding) return

  for (const name of WINDOWS_RUNTIME_FILES) {
    const target = path.join(bin, name)
    const isReal = await fs.lstat(target).then(
      (stats) => stats.isFile(),
      () => false,
    )

    if (isReal) continue

    await fs.rm(target, { recursive: true, force: true })
    await fs.copyFile(path.join(sourceBin, name), target)
  }
}

/**
 * Keeps one regular runtime library and points every traced copy at it.
 * The hashed external folder becomes a link to the canonical package folder.
 *
 * @param {{ resourcesDir: string, sourceBin: string, binRelative: string, target: BuildTarget }} params
 */
export async function canonicalizeOnnxRuntime(params) {
  const { resourcesDir, sourceBin, binRelative, target } = params
  const isWindows = target.platform === 'win32'
  const canonical = path.join(resourcesDir, 'node_modules', PACKAGE)
  const externalRoot = path.join(resourcesDir, '.next', 'node_modules')
  const hashedRoots = (await fs.readdir(externalRoot).catch(() => []))
    .filter((name) => name.startsWith(HASHED_PREFIX))
    .map((name) => path.join(externalRoot, name))

  const candidates = [canonical, ...hashedRoots]
  const staged = []

  for (const root of candidates) {
    const isStaged = await fs.access(path.join(root, 'dist', 'index.js')).then(
      () => true,
      () => false,
    )

    if (isStaged) staged.push(root)
  }

  if (staged.length === 0) return

  const canonicalPackage = staged.includes(canonical) ? canonical : staged[0]
  const binTarget = path.join(canonicalPackage, binRelative)
  const exists = await fs.access(sourceBin).then(
    () => true,
    () => false,
  )

  if (!exists) throw new Error(`Missing onnxruntime-node binaries: ${sourceBin}`)

  await fs.rm(binTarget, { recursive: true, force: true })
  await fs.cp(sourceBin, binTarget, { recursive: true, dereference: true })
  await collapseVersionedDylib(binTarget, target)

  for (const root of hashedRoots) {
    if (root === canonicalPackage) continue

    if (isWindows) {
      await hardLinkTree({ source: canonicalPackage, destination: root, target })
      continue
    }

    await fs.rm(root, { recursive: true, force: true })

    const linkTarget = path.relative(path.dirname(root), canonicalPackage)

    await fs.symlink(linkTarget, root, 'dir')
  }

  if (!isWindows) return

  for (const root of candidates) {
    await ensureWindowsRuntime({ packageRoot: root, binRelative, sourceBin, target })
  }
}
