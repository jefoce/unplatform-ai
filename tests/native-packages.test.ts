import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { copyNativePackages, nativePackages } from '../scripts/lib/native-packages.mjs'

interface NativeTarget {
  platform: string
  arch: string
  libc: 'glibc' | 'musl' | null
}

const DARWIN_ARM64: NativeTarget = { platform: 'darwin', arch: 'arm64', libc: null }
const LINUX_X64_MUSL: NativeTarget = { platform: 'linux', arch: 'x64', libc: 'musl' }
const WIN32_X64: NativeTarget = { platform: 'win32', arch: 'x64', libc: null }

const roots: string[] = []

async function tempRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'native-packages-'))

  roots.push(root)

  return root
}

afterEach(async () => {
  const dirs = roots.splice(0)

  await Promise.all(
    dirs.map((dir) => {
      return fs.rm(dir, { recursive: true, force: true })
    }),
  )
})

describe('nativePackages', () => {
  it('lists sharp, libvips and keyring for darwin', () => {
    expect(nativePackages(DARWIN_ARM64)).toEqual([
      '@img/sharp-darwin-arm64',
      '@img/sharp-libvips-darwin-arm64',
      '@napi-rs/keyring-darwin-arm64',
    ])
  })

  it('uses the musl packages for a musl linux target', () => {
    expect(nativePackages(LINUX_X64_MUSL)).toEqual([
      '@img/sharp-linuxmusl-x64',
      '@img/sharp-libvips-linuxmusl-x64',
      '@napi-rs/keyring-linux-x64-musl',
    ])
  })

  it('keeps libvips inside the sharp package on windows', () => {
    expect(nativePackages(WIN32_X64)).toEqual([
      '@img/sharp-win32-x64',
      '@napi-rs/keyring-win32-x64-msvc',
    ])
  })
})

describe('copyNativePackages', () => {
  it('replaces a traced partial package with the whole installed sharp package', async () => {
    const root = await tempRoot()
    const serverDir = path.join(root, '.next', 'standalone')
    const installed = path.join(root, 'node_modules', '@img', 'sharp-win32-x64', 'lib')
    const staged = path.join(serverDir, 'node_modules', '@img', 'sharp-win32-x64', 'lib')
    const keyring = path.join(root, 'node_modules', '@napi-rs', 'keyring-win32-x64-msvc')

    await fs.mkdir(installed, { recursive: true })
    await fs.writeFile(path.join(installed, 'sharp-win32-x64-0.35.5.node'), 'binding')
    await fs.writeFile(path.join(installed, 'libvips-42.dll'), 'dll')
    await fs.mkdir(staged, { recursive: true })
    await fs.writeFile(path.join(staged, 'sharp-win32-x64-0.35.5.node'), 'stale')
    await fs.mkdir(keyring, { recursive: true })
    await fs.writeFile(path.join(keyring, 'index.node'), 'keyring')

    await copyNativePackages({ root, serverDir, target: WIN32_X64 })

    await expect(
      fs.readFile(
        path.join(
          serverDir,
          'node_modules',
          '@img',
          'sharp-win32-x64',
          'lib',
          'sharp-win32-x64-0.35.5.node',
        ),
        'utf8',
      ),
    ).resolves.toBe('binding')

    await expect(
      fs.readFile(
        path.join(serverDir, 'node_modules', '@img', 'sharp-win32-x64', 'lib', 'libvips-42.dll'),
        'utf8',
      ),
    ).resolves.toBe('dll')

    await expect(
      fs.readFile(
        path.join(serverDir, 'node_modules', '@napi-rs', 'keyring-win32-x64-msvc', 'index.node'),
        'utf8',
      ),
    ).resolves.toBe('keyring')
  })

  it('copies the separate libvips package on darwin', async () => {
    const root = await tempRoot()
    const serverDir = path.join(root, '.next', 'standalone')
    const sharp = path.join(root, 'node_modules', '@img', 'sharp-darwin-arm64')
    const libvips = path.join(root, 'node_modules', '@img', 'sharp-libvips-darwin-arm64')
    const keyring = path.join(root, 'node_modules', '@napi-rs', 'keyring-darwin-arm64')

    await fs.mkdir(sharp, { recursive: true })
    await fs.writeFile(path.join(sharp, 'index.cjs'), 'sharp')
    await fs.mkdir(path.join(libvips, 'lib'), { recursive: true })
    await fs.writeFile(path.join(libvips, 'lib', 'libvips-cpp.dylib'), 'dylib')
    await fs.mkdir(keyring, { recursive: true })
    await fs.writeFile(path.join(keyring, 'index.node'), 'keyring')

    await copyNativePackages({ root, serverDir, target: DARWIN_ARM64 })

    await expect(
      fs.readFile(
        path.join(
          serverDir,
          'node_modules',
          '@img',
          'sharp-libvips-darwin-arm64',
          'lib',
          'libvips-cpp.dylib',
        ),
        'utf8',
      ),
    ).resolves.toBe('dylib')
  })
})
