import fs from 'node:fs/promises'
import path from 'node:path'

import { WINDOWS_RUNTIME_FILES } from '../../src/server/tools/onnx/windows-runtime-files.mjs'

const VERSIONED = /^(libonnxruntime\.\d+)\.\d+\.\d+\.dylib$/
const PACKAGE = 'onnxruntime-node'
const HASHED_PREFIX = `${PACKAGE}-`

/**
 * pnpm unpacks the versioned dylib symlink as a second full copy. The binding
 * loads the plain name, so the versioned name becomes a link to the real file.
 * Windows denies file symlinks by default, so it gets a hard link instead.
 */
export async function collapseVersionedDylib(dir, windows = process.platform === 'win32') {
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

    if (windows) {
      await fs.link(path.join(dir, alias), path.join(dir, name))
      continue
    }

    await fs.symlink(alias, path.join(dir, name))
  }
}

/**
 * Replaces `target` with a hard-linked mirror of `source`.
 * The packer follows a Windows junction and stores a second full copy, so
 * every file shares one inode instead.
 */
async function hardLinkTree(source, target) {
  await fs.rm(target, { recursive: true, force: true })
  await fs.mkdir(target, { recursive: true })

  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)

    if (entry.isDirectory()) {
      await hardLinkTree(from, to)
      continue
    }

    await fs.link(from, to)
  }
}

/**
 * Copies every Windows runtime DLL missing beside a staged binding.
 * Hard links count as real files. A symlink or junction is replaced.
 */
export async function ensureWindowsRuntime(params) {
  const { packageRoot, binRelative, sourceBin } = params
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
 * @param {{ resourcesDir: string, sourceBin: string, binRelative: string, windows?: boolean }} params
 */
export async function canonicalizeOnnxRuntime(params) {
  const { resourcesDir, sourceBin, binRelative } = params
  const windows = params.windows ?? process.platform === 'win32'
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
  await collapseVersionedDylib(binTarget, windows)

  for (const root of hashedRoots) {
    if (root === canonicalPackage) continue

    if (windows) {
      await hardLinkTree(canonicalPackage, root)
      continue
    }

    await fs.rm(root, { recursive: true, force: true })

    const linkTarget = path.relative(path.dirname(root), canonicalPackage)

    await fs.symlink(linkTarget, root, 'dir')
  }

  if (!windows) return

  for (const root of candidates) {
    await ensureWindowsRuntime({ packageRoot: root, binRelative, sourceBin })
  }
}
