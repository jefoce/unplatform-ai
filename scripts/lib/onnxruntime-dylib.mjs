import fs from 'node:fs/promises'
import path from 'node:path'

const VERSIONED = /^(libonnxruntime\.\d+)\.\d+\.\d+\.dylib$/
const PACKAGE = 'onnxruntime-node'
const HASHED_PREFIX = `${PACKAGE}-`

/**
 * pnpm unpacks the versioned dylib symlink as a second full copy. The binding
 * loads the plain name, so the versioned name becomes a link to the real file.
 */
export async function collapseVersionedDylib(dir) {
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
    await fs.symlink(alias, path.join(dir, name))
  }
}

/**
 * Keeps one regular runtime library and points every traced copy at it.
 * The hashed external folder becomes a link to the canonical package folder.
 *
 * @param {{ resourcesDir: string, sourceBin: string, binRelative: string }} params
 */
export async function canonicalizeOnnxRuntime(params) {
  const { resourcesDir, sourceBin, binRelative } = params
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
  await collapseVersionedDylib(binTarget)

  for (const root of hashedRoots) {
    if (root === canonicalPackage) continue

    await fs.rm(root, { recursive: true, force: true })

    const linkTarget =
      process.platform === 'win32'
        ? path.resolve(canonicalPackage)
        : path.relative(path.dirname(root), canonicalPackage)
    const type = process.platform === 'win32' ? 'junction' : 'dir'

    await fs.symlink(linkTarget, root, type)
  }
}
