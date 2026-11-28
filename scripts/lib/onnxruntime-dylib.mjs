import fs from 'node:fs/promises'
import path from 'node:path'

const VERSIONED = /^(libonnxruntime\.\d+)\.\d+\.\d+\.dylib$/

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
