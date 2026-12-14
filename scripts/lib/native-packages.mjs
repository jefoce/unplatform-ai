import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * Native platform packages the server loads for one build target.
 * Windows sharp bundles libvips beside its binding.
 */
export function nativePackages(target) {
  const { platform, arch, libc = null } = target

  if (platform === 'darwin') {
    return [
      `@img/sharp-darwin-${arch}`,
      `@img/sharp-libvips-darwin-${arch}`,
      `@napi-rs/keyring-darwin-${arch}`,
    ]
  }

  if (platform === 'linux') {
    const libcToken = libc === 'musl' ? 'musl' : 'gnu'
    const packageToken = libc === 'musl' ? 'linuxmusl' : 'linux'

    return [
      `@img/sharp-${packageToken}-${arch}`,
      `@img/sharp-libvips-${packageToken}-${arch}`,
      `@napi-rs/keyring-linux-${arch}-${libcToken}`,
    ]
  }

  if (platform === 'win32') {
    return [`@img/sharp-win32-${arch}`, `@napi-rs/keyring-win32-${arch}-msvc`]
  }

  throw new Error(`Unsupported native package platform ${platform}`)
}

/**
 * Copies whole native packages over traced partial copies in a staged server.
 */
export async function copyNativePackages(params) {
  const { root, serverDir, target } = params

  for (const name of nativePackages(target)) {
    const source = path.join(root, 'node_modules', name)
    const isInstalled = await fs.access(source).then(
      () => true,
      () => false,
    )

    if (!isInstalled) continue

    const destination = path.join(serverDir, 'node_modules', name)

    await fs.rm(destination, { recursive: true, force: true })
    await fs.cp(source, destination, { recursive: true, dereference: true })
  }
}
