// @ts-check
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const PACKAGE = 'onnxruntime-node'
const RUNTIME_DLL = 'onnxruntime.dll'

export const WINDOWS_RUNTIME_FILES = ['onnxruntime.dll', 'DirectML.dll', 'dxcompiler.dll']

const require = createRequire(import.meta.url)

/**
 * Package root of the installed onnxruntime-node.
 */
export function onnxRuntimePackageRoot() {
  return path.dirname(require.resolve(`${PACKAGE}/package.json`))
}

/**
 * Folder the binding loads for a platform and architecture.
 * @param {{ packageRoot?: string, platform?: string, arch?: string }} [params]
 */
export function onnxRuntimeBinDir(params = {}) {
  const {
    packageRoot = onnxRuntimePackageRoot(),
    platform = process.platform,
    arch = process.arch,
  } = params

  return path.join(packageRoot, 'bin', 'napi-v6', platform, arch)
}

/**
 * True only for a real file, so a symlink or junction never passes.
 * @param {string} file
 */
function isRealFile(file) {
  return fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() ?? false
}

/**
 * Throws when a Windows binding folder lacks a DLL the binding loads.
 * @param {{ dir?: string, platform?: string }} [params]
 */
export function assertBundledRuntime(params = {}) {
  const { dir = onnxRuntimeBinDir(), platform = process.platform } = params

  if (platform !== 'win32') {
    return
  }

  for (const name of WINDOWS_RUNTIME_FILES) {
    if (isRealFile(path.join(dir, name))) {
      continue
    }

    throw new Error(`The bundled ${name} is missing at ${dir}. Reinstall Unplatform AI.`)
  }
}

/**
 * First `1.x.y` version embedded in a native runtime file, or null.
 * @param {Buffer} bytes
 */
export function readEmbeddedVersion(bytes) {
  const match = bytes.toString('latin1').match(/\b1\.\d+\.\d+\b/)

  return match ? match[0] : null
}

/**
 * Throws when the native runtime file does not carry the package version.
 * Best effort: an unreadable version leaves the presence guard in charge.
 * @param {{ dir: string, expected: string, bytes?: Buffer }} params
 */
export function assertNativeVersion(params) {
  const { dir, expected, bytes } = params
  const data = bytes ?? fs.readFileSync(path.join(dir, RUNTIME_DLL))

  if (data.includes(Buffer.from(expected))) {
    return
  }

  const actual = readEmbeddedVersion(data) ?? 'an unknown version'

  throw new Error(
    `The bundled ${RUNTIME_DLL} reports ${actual}, but onnxruntime-node is ${expected} at ${dir}. Reinstall Unplatform AI.`,
  )
}

/**
 * Checks the runtime the worker just loaded against the package version.
 */
export function assertLoadedRuntime() {
  if (process.platform !== 'win32') {
    return
  }

  const packageRoot = onnxRuntimePackageRoot()
  const manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'))

  assertNativeVersion({ dir: onnxRuntimeBinDir({ packageRoot }), expected: manifest.version })
}

if (process.platform === 'win32') {
  assertBundledRuntime()
}
