#!/usr/bin/env node
// Packages the built-in tool models into deterministic archives and can
// create the GitHub draft release. Run --help for the flags.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { constants as zlibConstants, zstdCompressSync, zstdDecompressSync } from 'node:zlib'

import { SPDX_TEXTS } from '../spdx-texts.mjs'

const DEFAULT_MODELS_DIR = '/Volumes/ram/upai-models'
const DEFAULT_REPO = 'jefoce/unplatform-ai'
const DEFAULT_TAG = 'models-v1'
const RELEASE_TITLE = 'Models V1'
const ARCHIVE_SUFFIX = '.tar.zst'
const BLOCK = 512
const ZSTD_LEVEL = 22 // zstd's highest level, the archive hash must stay stable
const SHA256_PATTERN = /^[0-9a-f]{64}$/
const DISCOVERY_BASE_URL = 'https://huggingface.co/api/models'
const DISCOVERY_LIMIT = 50
const DISCOVERY_TERMS = ['realesrgan', 'real-esrgan', 'anime6b', 'sam2.1']
const FP32_MARKERS = ['fp32', 'float32']
const QUANTIZED_MARKERS = ['int8', 'uint8', 'quantized', 'q4', 'q8']
// Each search term points at the sources.json entry a maintainer fills next.
const DISCOVERY_ENTRIES = {
  realesrgan: 'realesr-x4v3',
  'real-esrgan': 'realesr-x4v3',
  anime6b: 'realesr-anime6b',
  'sam2.1': 'sam2-base',
}
const RELEASE_NOT_FOUND = 'release not found'
// Roles with more than one model use the tier to pick one.
// A single-model role has nothing to choose, so its source may omit the tier.
const TIERED_ROLES = new Set(['upscale', 'matting', 'segment', 'clean_up', 'restore'])
// Release notes group by role in this order, with the heading label.
const ROLE_SECTIONS = [
  ['upscale', 'Upscale'],
  ['matting', 'Remove background'],
  ['segment', 'Segment'],
  ['clean_up', 'Clean up'],
  ['restore', 'Restore'],
  ['face_detect', 'Face detect'],
  ['depth', 'Depth'],
  ['interpolate', 'Interpolate'],
  ['speech', 'Speech'],
  ['separate', 'Split sound'],
  ['lip_sync', 'Lip sync'],
  ['text_to_speech', 'Text to speech'],
]
const TIER_RANK = ['fast', 'balanced', 'quality', 'anime', 'faces', 'denoise', 'colorize']

/**
 * Parses flags and environment.
 * Flags win over the matching UPAI_MODELS_* variable.
 */
export function parseArgs(params) {
  const { argv, env } = params
  const options = {
    modelsDir: env.UPAI_MODELS_DIR || DEFAULT_MODELS_DIR,
    repo: env.UPAI_MODELS_REPO || DEFAULT_REPO,
    tag: env.UPAI_MODELS_TAG || DEFAULT_TAG,
    list: false,
    discover: null,
    repoLookup: null,
    only: null,
    skipDownload: false,
    upload: true,
    updateNotes: false,
    rebuildManifest: false,
    deleteAsset: null,
    emitAppManifest: null,
    selfTest: false,
    help: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]

    if (argument === '--list') {
      options.list = true
      continue
    }

    if (argument === '--discover') {
      const terms = []

      while (index + 1 < argv.length && !argv[index + 1].startsWith('--')) {
        index += 1
        terms.push(argv[index])
      }

      options.discover = terms.length > 0 ? terms : DISCOVERY_TERMS
      continue
    }

    if (argument.startsWith('--discover=')) {
      options.discover = [inlineValue(argument, '--discover')]
      continue
    }

    if (argument === '--skip-download') {
      options.skipDownload = true
      continue
    }

    if (argument === '--no-upload') {
      options.upload = false
      continue
    }

    if (argument === '--upload') {
      options.upload = true
      continue
    }

    if (argument === '--self-test') {
      options.selfTest = true
      continue
    }

    if (argument === '--update-notes') {
      options.updateNotes = true
      continue
    }

    if (argument === '--rebuild-manifest') {
      options.rebuildManifest = true
      continue
    }

    if (argument === '--help' || argument === '-h') {
      options.help = true
      continue
    }

    if (argument === '--delete-asset') {
      options.deleteAsset = valueAfter(argv, index, argument)
      index += 1
      continue
    }

    if (argument.startsWith('--delete-asset=')) {
      options.deleteAsset = inlineValue(argument, '--delete-asset')
      continue
    }

    if (argument === '--emit-app-manifest') {
      options.emitAppManifest = valueAfter(argv, index, argument)
      index += 1
      continue
    }

    if (argument.startsWith('--emit-app-manifest=')) {
      options.emitAppManifest = inlineValue(argument, '--emit-app-manifest')
      continue
    }

    if (argument === '--only') {
      options.only = valueAfter(argv, index, argument)
      index += 1
      continue
    }

    if (argument.startsWith('--only=')) {
      options.only = inlineValue(argument, '--only')
      continue
    }

    if (argument === '--dir') {
      options.modelsDir = valueAfter(argv, index, argument)
      index += 1
      continue
    }

    if (argument.startsWith('--dir=')) {
      options.modelsDir = inlineValue(argument, '--dir')
      continue
    }

    if (argument === '--repo') {
      options.repoLookup = valueAfter(argv, index, argument)
      index += 1
      continue
    }

    if (argument.startsWith('--repo=')) {
      options.repoLookup = inlineValue(argument, '--repo')
      continue
    }

    if (argument === '--release-repo') {
      options.repo = valueAfter(argv, index, argument)
      index += 1
      continue
    }

    if (argument.startsWith('--release-repo=')) {
      options.repo = inlineValue(argument, '--release-repo')
      continue
    }

    if (argument === '--tag') {
      options.tag = valueAfter(argv, index, argument)
      index += 1
      continue
    }

    if (argument.startsWith('--tag=')) {
      options.tag = inlineValue(argument, '--tag')
      continue
    }

    throw new Error(`unknown argument ${argument}`)
  }

  if (options.only !== null && options.only.trim() === '') {
    throw new Error('--only needs a model id')
  }

  if (options.deleteAsset !== null && options.deleteAsset.trim() === '') {
    throw new Error('--delete-asset needs an asset name')
  }

  if (options.emitAppManifest !== null && options.emitAppManifest.trim() === '') {
    throw new Error('--emit-app-manifest needs a path')
  }

  return options
}

function valueAfter(argv, index, flag) {
  const value = argv[index + 1]

  if (value === undefined) {
    throw new Error(`${flag} needs a value`)
  }

  return value
}

function inlineValue(argument, flag) {
  return argument.slice(flag.length + 1)
}

function printHelp() {
  console.log(`Usage: node scripts/models/package-models.mjs [flags]

  --list              Show the source table and exit
  --discover [term...] Probe Hugging Face for ONNX candidates, no download
  --repo <id>         Print one Hugging Face repo and every sibling
  --release-repo <owner/repo> Release repo, default $UPAI_MODELS_REPO or ${DEFAULT_REPO}
  --only <id>         Package one model
  --skip-download     Package files already under the models dir
  --no-upload         Package but skip the GitHub release
  --upload            Upload into the draft release (default)
  --update-notes      Rewrite the draft notes and title from the manifest and exit
  --rebuild-manifest  Rebuild dist/manifest.json from the release assets and sources.json
  --delete-asset <name>  Delete one asset from the draft release
  --emit-app-manifest <path>  Write the compact app model manifest to <path>
  --self-test         Check the deterministic packer on a fake model
  --dir <path>        Models dir, default $UPAI_MODELS_DIR or ${DEFAULT_MODELS_DIR}
  --tag <tag>         Release tag, default $UPAI_MODELS_TAG or ${DEFAULT_TAG}
  --help              Show this text`)
}

async function loadSources() {
  const file = fileURLToPath(new URL('./sources.json', import.meta.url))
  const data = JSON.parse(await fs.readFile(file, 'utf8'))

  if (!Array.isArray(data.models)) {
    throw new Error('sources.json needs a models array')
  }

  validateSources(data.models)

  return data.models
}

export function validateSources(sources) {
  const seen = new Set()

  for (const source of sources) {
    if (typeof source.id !== 'string' || source.id === '') {
      throw new Error('every source needs an id')
    }

    if (seen.has(source.id)) {
      throw new Error(`duplicate source ${source.id}`)
    }

    seen.add(source.id)

    validateLicense(source)

    if (!source.resolved) {
      continue
    }

    for (const field of ['role', 'repo', 'commit', 'revision']) {
      if (typeof source[field] !== 'string' || source[field] === '') {
        throw new Error(`${source.id} needs ${field}`)
      }
    }

    const hasTier = source.tier !== undefined && source.tier !== null

    if (TIERED_ROLES.has(source.role) || hasTier) {
      if (typeof source.tier !== 'string' || source.tier === '') {
        throw new Error(`${source.id} needs tier`)
      }
    }

    if (
      source.minFreeMemoryMb !== undefined &&
      (!Number.isInteger(source.minFreeMemoryMb) || source.minFreeMemoryMb <= 0)
    ) {
      throw new Error(`${source.id} has a bad minFreeMemoryMb`)
    }

    if (!Array.isArray(source.files) || source.files.length === 0) {
      throw new Error(`${source.id} needs files`)
    }

    for (const file of source.files) {
      if (typeof file.path !== 'string' || file.path === '') {
        throw new Error(`${source.id} has a file without a path`)
      }

      assertHttps(file.url)

      if (!Number.isInteger(file.bytes) || file.bytes <= 0) {
        throw new Error(`${source.id} ${file.path} needs bytes`)
      }

      if (file.sha256 !== undefined && !SHA256_PATTERN.test(file.sha256)) {
        throw new Error(`${source.id} ${file.path} has a bad sha256`)
      }
    }
  }
}

/**
 * Fails when a license id is not an exact SPDX id or a notice file is missing.
 */
/**
 * A license outside the SPDX list. Its exact text is a file in scripts/models/licenses.
 */
function hasOwnText(license) {
  return (
    typeof license.id === 'string' &&
    license.id.startsWith('LicenseRef-') &&
    typeof license.file === 'string' &&
    license.file !== ''
  )
}

function readLicenseFile(name) {
  return fs.readFile(fileURLToPath(new URL(`./licenses/${name}`, import.meta.url)), 'utf8')
}

function validateLicense(source) {
  const license = source.license

  if (typeof license !== 'object' || license === null) {
    throw new Error(`${source.id} needs a license`)
  }

  if (hasOwnText(license)) {
    assertHttps(license.url)
    return
  }

  if (typeof license.id !== 'string' || !Object.hasOwn(SPDX_TEXTS, license.id)) {
    throw new Error(`${source.id} license ${license.id} is not an exact SPDX id`)
  }

  assertHttps(license.url)

  for (const notice of license.notices ?? []) {
    if (typeof notice.file !== 'string' || notice.file === '') {
      throw new Error(`${source.id} has a notice without a file`)
    }

    assertHttps(notice.url)
  }
}

function assertHttps(value) {
  const url = new URL(value)

  if (url.protocol !== 'https:') {
    throw new Error(`source is not HTTPS: ${value}`)
  }
}

/**
 * Tier field for a manifest row.
 * An untiered role keeps the key out, so no undefined or null reaches JSON.
 */
function tierField(role, tier) {
  if (!TIERED_ROLES.has(role) || typeof tier !== 'string' || tier === '') {
    return {}
  }

  return { tier }
}

/**
 * Builds a ustar archive. Entries are sorted, mtime is 0, mode is 0644.
 * Same input gives the same bytes, so the compressed sha256 stays stable.
 */
export function buildTar(entries) {
  const sorted = [...entries].sort(byName)
  const parts = []

  for (const entry of sorted) {
    if (entry.name.includes('/') || entry.name.includes('\\')) {
      throw new Error(`tar entry must stay at the archive root: ${entry.name}`)
    }

    if (entry.name.length > 100) {
      throw new Error(`tar entry name is too long: ${entry.name}`)
    }

    parts.push(tarHeader(entry), entry.body)

    const padding = (BLOCK - (entry.body.byteLength % BLOCK)) % BLOCK

    if (padding > 0) {
      parts.push(Buffer.alloc(padding))
    }
  }

  parts.push(Buffer.alloc(BLOCK * 2))

  return Buffer.concat(parts)
}

function byName(left, right) {
  return compareText(left.name, right.name)
}

function byTierThenId(left, right) {
  const tierDiff = tierRank(left.tier) - tierRank(right.tier)

  if (tierDiff !== 0) {
    return tierDiff
  }

  return compareText(left.id, right.id)
}

function tierRank(tier) {
  const index = TIER_RANK.indexOf(tier)

  return index === -1 ? TIER_RANK.length : index
}

function compareText(left, right) {
  if (left < right) {
    return -1
  }

  if (left > right) {
    return 1
  }

  return 0
}

function tarHeader(entry) {
  const header = Buffer.alloc(BLOCK)

  header.write(entry.name, 0, 100, 'utf8')
  writeOctal(header, 100, 8, 0o644)
  writeOctal(header, 108, 8, 0)
  writeOctal(header, 116, 8, 0)
  writeOctal(header, 124, 12, entry.body.byteLength)
  writeOctal(header, 136, 12, 0)
  header.fill(0x20, 148, 156)
  header.write('0', 156, 1, 'ascii')
  header.write('ustar', 257, 5, 'ascii')
  header[262] = 0
  header.write('00', 263, 2, 'ascii')

  let checksum = 0

  for (const byte of header) {
    checksum += byte
  }

  header.write(checksum.toString(8).padStart(6, '0'), 148, 6, 'ascii')
  header[154] = 0
  header[155] = 0x20

  return header
}

function writeOctal(buffer, offset, length, value) {
  buffer.write(value.toString(8).padStart(length - 1, '0'), offset, length - 1, 'ascii')
  buffer[offset + length - 1] = 0
}

function sha256Of(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

async function hashFile(file) {
  const hash = createHash('sha256')

  for await (const chunk of createReadStream(file)) {
    hash.update(chunk)
  }

  return hash.digest('hex')
}

/**
 * Downloads one file over HTTPS and resumes from its .part file.
 * A pinned sha256 is checked before the rename, a mismatch drops the part.
 */
export async function downloadFile(params) {
  const { url, target, bytes, sha256, fetcher = fetch } = params

  assertHttps(url)

  const part = `${target}.part`

  await fs.mkdir(path.dirname(target), { recursive: true })

  if (await isComplete({ file: target, bytes, sha256 })) {
    return { path: target, skipped: true }
  }

  await fs.rm(target, { force: true })

  let start = await sizeOf(part)

  if (bytes !== undefined && start > bytes) {
    await fs.rm(part, { force: true })
    start = 0
  }

  if (bytes !== undefined && start === bytes) {
    await finishPart({ part, target, bytes, sha256 })

    return { path: target, skipped: false }
  }

  const headers = start > 0 ? { Range: `bytes=${start}-` } : undefined
  const response = await fetcher(url, headers === undefined ? {} : { headers })

  if (response.status === 416 && start > 0) {
    throw new Error(`server rejected the Range resume for ${url}, remove ${part}`)
  }

  if (!response.ok) {
    throw new Error(`download failed with ${response.status} for ${url}`)
  }

  const isResumed = start > 0 && response.status === 206

  if (response.body === null) {
    throw new Error(`download has no body for ${url}`)
  }

  await pipeline(
    Readable.fromWeb(response.body),
    createWriteStream(part, { flags: isResumed ? 'a' : 'w' }),
  )
  await finishPart({ part, target, bytes, sha256 })

  return { path: target, skipped: false }
}

async function isComplete(params) {
  const { file, bytes, sha256 } = params
  const size = await sizeOf(file)

  if (size === 0) {
    return false
  }

  if (bytes !== undefined && size !== bytes) {
    return false
  }

  if (sha256 !== undefined) {
    return (await hashFile(file)) === sha256
  }

  return true
}

async function sizeOf(file) {
  const stat = await fs.stat(file).catch(() => null)

  return stat === null ? 0 : stat.size
}

async function finishPart(params) {
  const { part, target, bytes, sha256 } = params

  if (bytes !== undefined) {
    const size = await sizeOf(part)

    if (size !== bytes) {
      throw new Error(`${path.basename(target)} has ${size} bytes, expected ${bytes}`)
    }
  }

  if (sha256 !== undefined) {
    const actual = await hashFile(part)

    if (actual !== sha256) {
      await fs.rm(part, { force: true })
      throw new Error(`${path.basename(target)} sha256 ${actual}, expected ${sha256}`)
    }
  }

  await fs.rename(part, target)
}

/**
 * Packs one model and its LICENSE into a deterministic .tar.zst.
 * Model files go to the archive root, the license is always named LICENSE.
 */
export async function packageModel(params) {
  const { source, filesDir, outDir } = params
  const entries = []
  const seen = new Set()

  for (const file of source.files) {
    const name = path.basename(file.path)

    if (name === 'LICENSE' || seen.has(name)) {
      throw new Error(`${source.id} has a conflicting file name ${name}`)
    }

    seen.add(name)

    const body = await readBytes(path.join(filesDir, name))

    if (body.byteLength !== file.bytes) {
      throw new Error(`${source.id} ${name} has ${body.byteLength} bytes, expected ${file.bytes}`)
    }

    if (file.sha256 !== undefined && sha256Of(body) !== file.sha256) {
      throw new Error(`${source.id} ${name} does not match its pinned sha256`)
    }

    entries.push({ name, body })
  }

  entries.push({ name: 'LICENSE', body: await readBytes(path.join(filesDir, 'LICENSE')) })

  const archive = zstdCompressSync(buildTar(entries), {
    params: { [zlibConstants.ZSTD_c_compressionLevel]: ZSTD_LEVEL },
  })
  const archiveName = `${source.id}-${source.revision}${ARCHIVE_SUFFIX}`
  const archivePath = path.join(outDir, archiveName)
  const tempPath = `${archivePath}.tmp`

  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(tempPath, archive)
  await fs.rename(tempPath, archivePath)

  const files = entries
    .filter((entry) => entry.name !== 'LICENSE')
    .sort(byName)
    .map((entry) => {
      return { name: entry.name, bytes: entry.body.byteLength, sha256: sha256Of(entry.body) }
    })

  return {
    archivePath,
    manifest: {
      id: source.id,
      role: source.role,
      ...tierField(source.role, source.tier),
      revision: source.revision,
      source: { repo: source.repo, commit: source.commit },
      archive: archiveName,
      bytes: archive.byteLength,
      extractedBytes: entries.reduce((sum, entry) => sum + entry.body.byteLength, 0),
      sha256: sha256Of(archive),
      license: source.license.id,
      files,
    },
  }
}

async function readBytes(file) {
  try {
    return await fs.readFile(file)
  } catch (error) {
    if (error instanceof Error && error.code === 'ENOENT') {
      throw new Error(`missing ${file}, run without --skip-download`)
    }

    throw error
  }
}

/**
 * Writes manifest.json next to the archives.
 * Models from earlier runs stay, so an incremental run keeps the full table.
 */
export async function writeManifest(params) {
  const { outDir, tag, models, replace = false } = params
  const target = path.join(outDir, 'manifest.json')
  const temp = `${target}.tmp`
  const merged = replace ? models : await mergeManifest({ target, models })

  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(temp, `${JSON.stringify({ tag, models: merged }, null, 2)}\n`)
  await fs.rename(temp, target)

  return target
}

async function mergeManifest(params) {
  const { target, models } = params
  let existing = []

  try {
    const data = JSON.parse(await fs.readFile(target, 'utf8'))
    existing = Array.isArray(data.models) ? data.models : []
  } catch (error) {
    if (!(error instanceof Error) || error.code !== 'ENOENT') {
      throw error
    }
  }

  const byId = new Map(
    existing.map((model) => {
      return [model.id, model]
    }),
  )

  for (const model of models) {
    byId.set(model.id, model)
  }

  return [...byId.values()]
}

async function readManifest(outDir) {
  const file = path.join(outDir, 'manifest.json')
  const data = JSON.parse(await fs.readFile(file, 'utf8'))

  if (!Array.isArray(data.models)) {
    throw new Error('manifest.json needs a models array')
  }

  return { tag: typeof data.tag === 'string' ? data.tag : null, models: data.models }
}

function digestSha256(digest) {
  if (typeof digest !== 'string' || digest === '') {
    return null
  }

  const value = digest.startsWith('sha256:') ? digest.slice('sha256:'.length) : digest

  return SHA256_PATTERN.test(value) ? value : null
}

/**
 * Builds one manifest row from a release asset and its source entry.
 * The asset digest fills the archive sha256 when GitHub reports it.
 */
function manifestFromAsset(params) {
  const { asset, source } = params
  const files = source.files.map((file) => {
    const entry = { name: path.basename(file.path), bytes: file.bytes }

    if (typeof file.sha256 === 'string') {
      entry.sha256 = file.sha256
    }

    return entry
  })

  return {
    id: source.id,
    role: source.role,
    ...tierField(source.role, source.tier),
    revision: source.revision,
    source: { repo: source.repo, commit: source.commit },
    archive: asset.name,
    bytes: Number.isInteger(asset.size) && asset.size > 0 ? asset.size : null,
    sha256: digestSha256(asset.digest),
    license: source.license.id,
    files,
  }
}

/**
 * Rebuilds the manifest rows from release asset names and sources.json.
 * Assets without a source are reported instead of guessed.
 */
export function manifestFromAssets(params) {
  const { assets, sources } = params
  const byArchive = new Map()

  for (const source of sources) {
    if (!source.resolved) {
      continue
    }

    byArchive.set(`${source.id}-${source.revision}${ARCHIVE_SUFFIX}`, source)
  }

  const models = []
  const unmatched = []

  for (const asset of assets) {
    if (typeof asset?.name !== 'string' || !asset.name.endsWith(ARCHIVE_SUFFIX)) {
      continue
    }

    const source = byArchive.get(asset.name)

    if (source === undefined) {
      unmatched.push(asset.name)
      continue
    }

    models.push(manifestFromAsset({ asset, source }))
  }

  return { models, unmatched }
}

/**
 * Reads one release with its assets.
 * Null means absent, and only when gh reports "release not found".
 */
function viewRelease(params) {
  const { repo, tag } = params
  const view = spawnSync(
    'gh',
    ['release', 'view', tag, '--repo', repo, '--json', 'tagName,isDraft,assets'],
    { encoding: 'utf8' },
  )

  if (view.error !== undefined) {
    throw new Error(`gh CLI is not available: ${view.error.message}`)
  }

  if (view.status !== 0) {
    const stderr = (view.stderr ?? '').trim()

    if (stderr.toLowerCase().includes(RELEASE_NOT_FOUND)) {
      return null
    }

    throw new Error(`gh release view failed for ${tag}: ${stderr || `exit ${view.status}`}`)
  }

  const data = JSON.parse(view.stdout)

  if (!Array.isArray(data.assets)) {
    throw new Error(`gh release view ${tag} returned no assets`)
  }

  return { tagName: data.tagName, isDraft: Boolean(data.isDraft), assets: data.assets }
}

function listReleaseAssets(params) {
  const release = viewRelease(params)

  if (release === null) {
    throw new Error(`release ${params.tag} not found`)
  }

  return release.assets
}

async function rebuildManifest(params) {
  const { sources, options } = params
  const outDir = path.join(options.modelsDir, 'dist')
  const assets = listReleaseAssets({ repo: options.repo, tag: options.tag })
  const { models, unmatched } = manifestFromAssets({ assets, sources })

  for (const name of unmatched) {
    console.log(`[models] no source for asset ${name}`)
  }

  const target = await writeManifest({ outDir, tag: options.tag, models, replace: true })

  console.log(`[models] manifest ${target} models=${models.length}`)

  return { outDir, tag: options.tag, models }
}

async function updateNotes(params) {
  const { options, rebuilt } = params
  const outDir = path.join(options.modelsDir, 'dist')
  const manifest = rebuilt ?? (await readManifest(outDir))
  const tag = manifest.tag ?? options.tag
  const notesFile = await writeReleaseNote({ outDir, tag, models: manifest.models })

  console.log(`[models] notes ${notesFile}`)
  editNotes({ repo: options.repo, tag, notesFile })
}

export async function writeReleaseNote(params) {
  const { outDir, tag, models } = params
  const lines = [`Model archives for the built-in tools, tag \`${tag}\`.`]

  for (const [role, label] of ROLE_SECTIONS) {
    const group = models.filter((model) => {
      return model.role === role
    })

    if (group.length === 0) {
      continue
    }

    lines.push(
      '',
      `**${label}**`,
      '',
      '| Model | Tier | Revision | Archive | License |',
      '|---|---|---|---|---|',
    )

    for (const model of [...group].sort(byTierThenId)) {
      lines.push(
        `| ${model.id} | ${model.tier ?? '-'} | ${model.revision} | ${model.archive} ${formatSize(model.bytes)} | ${model.license} |`,
      )
    }
  }

  lines.push('', 'Each archive holds the model files and its LICENSE at the root.', '')

  const target = path.join(outDir, 'RELEASE.md')

  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(target, lines.join('\n'))

  return target
}

function editNotes(params) {
  const { repo, tag, notesFile } = params
  const edited = spawnSync(
    'gh',
    ['release', 'edit', tag, '--repo', repo, '--notes-file', notesFile, '--title', RELEASE_TITLE],
    {
      stdio: 'inherit',
    },
  )

  if (edited.error !== undefined) {
    throw new Error(`gh CLI is not available: ${edited.error.message}`)
  }

  if (edited.status !== 0) {
    throw new Error(`gh release edit failed for ${tag}`)
  }
}

async function uploadArchives(params) {
  const { repo, tag, archivePaths, notesFile, outDir } = params
  const release = viewRelease({ repo, tag })

  if (release === null) {
    const created = spawnSync(
      'gh',
      [
        'release',
        'create',
        tag,
        '--repo',
        repo,
        '--draft',
        '--title',
        RELEASE_TITLE,
        '--notes-file',
        notesFile,
      ],
      { stdio: 'inherit' },
    )

    if (created.error !== undefined) {
      throw new Error(`gh CLI is not available: ${created.error.message}`)
    }

    if (created.status !== 0) {
      throw new Error(`gh release create failed for ${tag}`)
    }

    console.log('release: created')
  } else if (!release.isDraft) {
    throw new Error(`release ${tag} is published, refusing to change it`)
  } else {
    console.log('release: existing draft')
  }

  for (const archivePath of archivePaths) {
    const manifest = await readManifest(outDir)
    const currentNotes = await writeReleaseNote({ outDir, tag, models: manifest.models })

    editNotes({ repo, tag, notesFile: currentNotes })

    console.log(`[models] upload ${path.basename(archivePath)}`)

    const uploaded = spawnSync('gh', ['release', 'upload', tag, archivePath, '--repo', repo], {
      stdio: 'inherit',
    })

    if (uploaded.status !== 0) {
      throw new Error(`gh release upload failed for ${path.basename(archivePath)}`)
    }
  }

  console.log(`gh release edit ${tag} --repo ${repo} --draft=false --prerelease`)
}

function deleteAsset(params) {
  const { repo, tag, name } = params
  const deleted = spawnSync('gh', ['release', 'delete-asset', tag, name, '--repo', repo, '--yes'], {
    encoding: 'utf8',
  })

  if (deleted.error !== undefined) {
    throw new Error(`gh CLI is not available: ${deleted.error.message}`)
  }

  if (deleted.status !== 0) {
    throw new Error(`gh release delete-asset failed for ${name}: ${(deleted.stderr ?? '').trim()}`)
  }

  console.log(`[models] deleted asset ${name}`)
}

/**
 * Rows for the app model manifest.
 * A model without a memory floor keeps a null and is reported by the caller.
 */
export function buildAppManifest(params) {
  const { models, sources, repo, tag } = params
  const byId = new Map(
    sources.map((source) => {
      return [source.id, source]
    }),
  )
  const rows = []
  const missingFloor = []

  for (const model of models) {
    const source = byId.get(model.id)
    const floor = source?.minFreeMemoryMb

    if (!Number.isInteger(floor)) {
      missingFloor.push(model.id)
    }

    rows.push({
      id: model.id,
      role: model.role,
      ...tierField(model.role, model.tier),
      archiveUrl: `https://github.com/${repo}/releases/download/${tag}/${model.archive}`,
      archiveBytes: model.bytes,
      archiveSha256: model.sha256,
      license: model.license,
      minFreeMemoryMb: Number.isInteger(floor) ? floor : null,
    })
  }

  return { rows, missingFloor }
}

async function emitAppManifest(params) {
  const { options, sources, rebuilt } = params
  const outDir = path.join(options.modelsDir, 'dist')
  const manifest = rebuilt ?? (await readManifest(outDir))
  const tag = manifest.tag ?? options.tag
  const { rows, missingFloor } = buildAppManifest({
    models: manifest.models,
    sources,
    repo: options.repo,
    tag,
  })
  const target = path.resolve(options.emitAppManifest)

  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, `${JSON.stringify({ models: rows })}\n`)

  for (const id of missingFloor) {
    console.log(`[models] warning: ${id} has no minFreeMemoryMb, skipped`)
  }

  console.log(`[models] app manifest ${target} models=${rows.length}`)
}

function listSources(sources) {
  for (const source of sources) {
    const tier = source.tier ?? '-'

    if (!source.resolved) {
      console.log(`[models] ${source.id} ${source.role} ${tier} unresolved, skipped`)
      continue
    }

    const total = source.files.reduce((sum, file) => sum + file.bytes, 0)

    console.log(
      `[models] ${source.id} ${source.role} ${tier} ${source.files.length} file(s) ${total} bytes ${source.minFreeMemoryMb} MB ${source.repo}@${source.revision}`,
    )
  }
}

function discoveryUrl(term) {
  const query = new URLSearchParams({
    search: term,
    limit: String(DISCOVERY_LIMIT),
    full: 'true',
    blobs: 'true',
  })

  return `${DISCOVERY_BASE_URL}?${query.toString()}`
}

function repoUrl(repoId) {
  return `${DISCOVERY_BASE_URL}/${repoId}?full=true&blobs=true`
}

/**
 * Parses one Hugging Face search page.
 * Repos without an ONNX file are dropped before they reach the printer.
 */
export function parseDiscovery(models) {
  if (!Array.isArray(models)) {
    return []
  }

  const candidates = []

  for (const model of models) {
    if (typeof model?.id !== 'string' || model.id === '') {
      continue
    }

    if (!hasOnnxFile(model)) {
      continue
    }

    candidates.push({
      id: model.id,
      downloads: Number.isInteger(model.downloads) ? model.downloads : 0,
      license: licenseTag(model),
      gated: Boolean(model.gated),
      files: modelFiles(model),
    })
  }

  return candidates
}

function parseRepo(model) {
  if (typeof model?.id !== 'string' || model.id === '') {
    return null
  }

  return {
    id: model.id,
    license: licenseTag(model),
    gated: Boolean(model.gated),
    files: modelFiles(model),
  }
}

function repoFiles(model) {
  if (!Array.isArray(model.siblings)) {
    return []
  }

  const files = []

  for (const sibling of model.siblings) {
    const name = sibling?.rfilename

    if (typeof name !== 'string') {
      continue
    }

    files.push({ path: name, bytes: siblingSize(sibling) })
  }

  return files
}

function isOnnxFile(name) {
  return name.toLowerCase().endsWith('.onnx')
}

function isModelFile(name) {
  const lower = name.toLowerCase()

  return lower.endsWith('.onnx') || lower.endsWith('.onnx_data')
}

function hasOnnxFile(model) {
  return repoFiles(model).some((file) => {
    return isOnnxFile(file.path)
  })
}

function modelFiles(model) {
  return repoFiles(model)
    .filter((file) => {
      return isModelFile(file.path)
    })
    .sort((left, right) => {
      return left.path.localeCompare(right.path)
    })
}

function siblingSize(sibling) {
  if (Number.isInteger(sibling.size) && sibling.size > 0) {
    return sibling.size
  }

  if (Number.isInteger(sibling.lfs?.size) && sibling.lfs.size > 0) {
    return sibling.lfs.size
  }

  return null
}

function licenseTag(model) {
  if (!Array.isArray(model.tags)) {
    return 'unknown'
  }

  for (const tag of model.tags) {
    if (typeof tag === 'string' && tag.startsWith('license:')) {
      return tag.slice('license:'.length)
    }
  }

  return 'unknown'
}

function formatSize(bytes) {
  if (bytes === null) {
    return 'size unknown'
  }

  const megabytes = (bytes / (1024 * 1024)).toFixed(1)

  return `${megabytes} MB (${bytes} bytes)`
}

function formatFile(file) {
  return `${file.path} ${formatSize(file.bytes)}`
}

function formatCandidate(candidate) {
  const files = candidate.files
    .map((file) => {
      return formatFile(file)
    })
    .join(', ')

  return `[models] ${candidate.id} downloads=${candidate.downloads} license=${candidate.license} gated=${candidate.gated ? 'yes' : 'no'} onnx=${files}`
}

function onnxTotal(files) {
  const onnx = files.filter((file) => {
    return isModelFile(file.path)
  })
  const sized = onnx.filter((file) => {
    return file.bytes !== null
  })
  const bytes = sized.reduce((sum, file) => {
    return sum + file.bytes
  }, 0)

  return { bytes, count: onnx.length, sized: sized.length }
}

function hasVariant(paths, markers) {
  return paths.some((name) => {
    const lower = name.toLowerCase()

    return markers.some((marker) => {
      return lower.includes(marker)
    })
  })
}

function discoverySuggestion(params) {
  const { term, candidates, sources } = params
  const sourceId = Object.hasOwn(DISCOVERY_ENTRIES, term) ? DISCOVERY_ENTRIES[term] : undefined

  if (sourceId === undefined || candidates.length === 0) {
    return null
  }

  const source = sources.find((entry) => {
    return entry.id === sourceId
  })

  if (source === undefined || source.resolved) {
    return null
  }

  const best = candidates[0]
  const paths = best.files.map((file) => {
    return file.path
  })

  return `[models] suggest sources.json ${sourceId}: repo ${best.id}, files ${paths.join(', ')}`
}

/**
 * Queries the Hugging Face search API for ONNX candidates.
 * Only metadata is read, weights never leave the API.
 */
export async function discoverModels(params) {
  const { terms, sources = [], fetcher = fetch, out = console.log } = params

  for (const term of terms) {
    const response = await fetcher(discoveryUrl(term))

    if (!response.ok) {
      throw new Error(`Hugging Face returned ${response.status} for ${term}`)
    }

    const models = await response.json()
    const reviewed = Array.isArray(models) ? models.length : 0
    const candidates = parseDiscovery(models)

    out(
      `[models] discover ${term} http=${response.status} repos=${reviewed} candidates=${candidates.length}`,
    )

    if (candidates.length === 0) {
      out(`no hits for ${term} (http ${response.status}, ${reviewed} repos reviewed)`)
      continue
    }

    for (const candidate of candidates) {
      out(formatCandidate(candidate))
    }

    const suggestion = discoverySuggestion({ term, candidates, sources })

    if (suggestion !== null) {
      out(suggestion)
    }
  }
}

/**
 * Prints one Hugging Face repo and every sibling as the discovery sanity check.
 * Search is bypassed on purpose so a known ONNX repo always shows its files.
 */
export async function discoverRepo(params) {
  const { repoId, fetcher = fetch, out = console.log } = params
  const response = await fetcher(repoUrl(repoId))

  if (!response.ok) {
    throw new Error(`Hugging Face returned ${response.status} for ${repoId}`)
  }

  const repo = parseRepo(await response.json())

  if (repo === null) {
    throw new Error(`Hugging Face returned no model for ${repoId}`)
  }

  out(
    `[models] repo ${repo.id} license=${repo.license} gated=${repo.gated ? 'yes' : 'no'} files=${repo.files.length} http=${response.status}`,
  )

  for (const file of repo.files) {
    out(`[models]   ${formatFile(file)}`)
  }

  const total = onnxTotal(repo.files)

  if (total.count > 0 && total.sized > 0) {
    const suffix = total.sized === total.count ? '' : ` (${total.sized}/${total.count} sized)`

    out(`[models]   onnx total ${formatSize(total.bytes)}${suffix}`)
  }

  const paths = repo.files.map((file) => {
    return file.path
  })

  if (hasVariant(paths, FP32_MARKERS) && hasVariant(paths, QUANTIZED_MARKERS)) {
    out('[models]   variants fp32 and quantized')
  }

  return repo
}

async function unavailable(action) {
  try {
    await action()
  } catch (error) {
    const message = error instanceof Error ? error.message : error

    console.log(`discovery unavailable: ${message}`)
  }
}

async function runDiscovery(params) {
  const { terms, sources } = params

  await unavailable(() => {
    return discoverModels({ terms, sources })
  })
}

async function runRepoLookup(params) {
  const { repoId } = params

  await unavailable(() => {
    return discoverRepo({ repoId })
  })
}

async function downloadSource(params) {
  const { source, filesDir } = params

  for (const file of source.files) {
    const name = path.basename(file.path)

    await downloadFile({
      url: file.url,
      target: path.join(filesDir, name),
      bytes: file.bytes,
      sha256: file.sha256,
    })
    console.log(`[models] ready ${source.id}/${name}`)
  }

  await writeLicense({ source, filesDir })
  console.log(`[models] ready ${source.id}/LICENSE`)
}

/**
 * SPDX text for a pack, followed by every upstream notice file.
 */
export async function licenseTextFor(source) {
  if (hasOwnText(source.license)) {
    return readLicenseFile(source.license.file)
  }

  const base = SPDX_TEXTS[source.license.id]

  if (typeof base !== 'string') {
    throw new Error(`${source.id} license ${source.license.id} is not an exact SPDX id`)
  }

  const parts = [base.trimEnd()]

  for (const notice of source.license.notices ?? []) {
    parts.push((await readLicenseFile(notice.file)).trimEnd())
  }

  return `${parts.join('\n\n')}\n`
}

async function writeLicense(params) {
  const { source, filesDir } = params

  await fs.writeFile(path.join(filesDir, 'LICENSE'), await licenseTextFor(source))
}

async function packageSources(params) {
  const { sources, options } = params
  const outDir = path.join(options.modelsDir, 'dist')
  const packaged = []
  let matched = false

  for (const source of sources) {
    if (options.only !== null && source.id !== options.only) {
      continue
    }

    matched = true

    if (!source.resolved) {
      console.log(`[models] skip ${source.id}: ${source.note ?? 'unresolved source'}`)
      continue
    }

    const filesDir = path.join(options.modelsDir, 'downloads', source.id)

    await fs.mkdir(filesDir, { recursive: true })

    if (options.skipDownload) {
      console.log(`[models] package ${source.id} from disk`)
    } else {
      await downloadSource({ source, filesDir })
    }

    const result = await packageModel({ source, filesDir, outDir })

    console.log(
      `[models] archive ${result.manifest.archive} ${result.manifest.bytes} bytes sha256 ${result.manifest.sha256}`,
    )
    packaged.push(result)
  }

  if (options.only !== null && !matched) {
    throw new Error(`--only ${options.only} is not in sources.json`)
  }

  return { outDir, packaged }
}

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const BUILTIN_MODELS_FILES = [
  path.join(REPO_ROOT, 'src/core/models/builtin-models.ts'),
  path.join(REPO_ROOT, 'src/core/models/builtin-models-extra.ts'),
]
const SOURCES_FILE = fileURLToPath(new URL('./sources.json', import.meta.url))

/**
 * Rewrites one pack row in the app and its license url in sources.json.
 */
export async function updateAppFiles(params) {
  const { source, manifest, builtinFile, sourcesFile = SOURCES_FILE } = params
  const files = params.builtinFiles ?? BUILTIN_MODELS_FILES
  const target = builtinFile ?? (await builtinFileFor({ id: source.id, files }))

  await updateBuiltinFile({ id: source.id, manifest, file: target })
  await updateSourcesFile({ id: source.id, license: manifest.license, file: sourcesFile })
}

/**
 * Builtin list that holds the pack, since the lists are split by size.
 */
async function builtinFileFor(params) {
  const { id, files } = params
  const marker = `    id: '${id}',`

  for (const file of files) {
    const text = await fs.readFile(file, 'utf8')

    if (text.includes(marker)) {
      return file
    }
  }

  throw new Error(`No builtin models file has ${id}`)
}

function formatBytesLiteral(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '_')
}

async function updateBuiltinFile(params) {
  const { id, manifest, file } = params
  const text = await fs.readFile(file, 'utf8')
  const marker = `    id: '${id}',`
  const markerIndex = text.indexOf(marker)

  if (markerIndex === -1) {
    throw new Error(`${path.basename(file)} has no ${id}`)
  }

  const start = text.lastIndexOf('\n  {', markerIndex)
  const end = text.indexOf('\n  },', markerIndex) + '\n  },'.length

  if (start === -1 || end < markerIndex) {
    throw new Error(`${path.basename(file)} has no block for ${id}`)
  }

  let block = text.slice(start, end)
  block = replaceField(block, 'archiveBytes', formatBytesLiteral(manifest.bytes))
  block = replaceField(block, 'extractedBytes', formatBytesLiteral(manifest.extractedBytes))
  block = replaceField(block, 'archiveSha256', `'${manifest.sha256}'`)
  block = replaceField(block, 'license', `'${manifest.license}'`)

  await fs.writeFile(file, text.slice(0, start) + block + text.slice(end))
}

function replaceField(block, name, value) {
  const pattern = new RegExp(`^([ \t]*)${name}: [^\\n]+,$`, 'm')

  if (!pattern.test(block)) {
    throw new Error(`builtin entry has no ${name}`)
  }

  return block.replace(pattern, `$1${name}: ${value},`)
}

async function updateSourcesFile(params) {
  const { id, license, file } = params
  const data = JSON.parse(await fs.readFile(file, 'utf8'))
  const source = data.models.find((entry) => {
    return entry.id === id
  })

  if (source === undefined) {
    throw new Error(`sources.json has no ${id}`)
  }

  source.license.id = license

  // A license with its own text keeps its own link.
  if (hasOwnText(source.license)) {
    return
  }

  source.license.url = `https://spdx.org/licenses/${license}.html`

  await fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`)
}

async function main(params = {}) {
  const { argv = process.argv.slice(2), env = process.env } = params
  const options = parseArgs({ argv, env })

  if (options.help) {
    printHelp()
    return
  }

  if (options.selfTest) {
    await selfTest()
    return
  }

  if (options.deleteAsset !== null) {
    deleteAsset({ repo: options.repo, tag: options.tag, name: options.deleteAsset })
    return
  }

  if (options.repoLookup !== null) {
    await runRepoLookup({ repoId: options.repoLookup })
    return
  }

  const sources = await loadSources()

  if (options.discover !== null) {
    await runDiscovery({ terms: options.discover, sources })
    return
  }

  if (options.list) {
    listSources(sources)
    return
  }

  let rebuilt = null

  if (options.rebuildManifest) {
    rebuilt = await rebuildManifest({ sources, options })
  }

  if (options.emitAppManifest !== null) {
    await emitAppManifest({ options, sources, rebuilt })
    return
  }

  if (options.updateNotes) {
    await updateNotes({ options, rebuilt })
    return
  }

  if (rebuilt !== null) {
    return
  }

  const { outDir, packaged } = await packageSources({ sources, options })

  if (packaged.length === 0) {
    console.log('[models] nothing to package')
    return
  }

  if (options.only !== null) {
    for (const entry of packaged) {
      const source = sources.find((candidate) => {
        return candidate.id === entry.manifest.id
      })

      await updateAppFiles({ source, manifest: entry.manifest })
    }
  }

  const models = packaged.map((entry) => entry.manifest)
  const manifestPath = await writeManifest({ outDir, tag: options.tag, models })
  const manifest = await readManifest(outDir)
  const notesFile = await writeReleaseNote({ outDir, tag: options.tag, models: manifest.models })

  console.log(`[models] manifest ${manifestPath}`)

  if (!options.upload) {
    console.log('[models] upload skipped')
    return
  }

  await uploadArchives({
    repo: options.repo,
    tag: options.tag,
    archivePaths: packaged.map((entry) => entry.archivePath),
    notesFile,
    outDir,
  })
}

function fakeModelBody(size) {
  const buffer = Buffer.alloc(size)
  let state = 0x12345678

  for (let index = 0; index < size; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    buffer[index] = (state >>> 24) & 0xff
  }

  return buffer
}

function tarNames(buffer) {
  const names = []
  let offset = 0

  while (offset + BLOCK <= buffer.length) {
    const header = buffer.subarray(offset, offset + BLOCK)

    if (header.every((byte) => byte === 0)) {
      break
    }

    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/u, '')
    const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/u, '').trim()
    const size = Number.parseInt(sizeText, 8)

    if (!Number.isFinite(size)) {
      throw new Error(`self-test found a bad tar size for ${name}`)
    }

    names.push(name)
    offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK
  }

  return names
}

async function selfTest() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-models-self-test-'))
  const body = fakeModelBody(2 * 1024 * 1024)
  const source = {
    id: 'self-test',
    role: 'upscale',
    tier: 'fast',
    revision: 'test',
    repo: 'self/test',
    commit: 'self-test',
    files: [{ path: 'self-test.onnx', bytes: body.byteLength, sha256: sha256Of(body) }],
    license: { id: 'MIT', url: 'https://example.com/LICENSE' },
  }
  const filesDir = path.join(root, 'downloads', source.id)
  const outDir = path.join(root, 'dist')

  await fs.mkdir(filesDir, { recursive: true })
  await fs.writeFile(path.join(filesDir, 'self-test.onnx'), body)
  await fs.writeFile(path.join(filesDir, 'LICENSE'), 'MIT\n')
  await fs.writeFile(path.join(filesDir, 'README.md'), 'excluded\n')
  await fs.writeFile(path.join(filesDir, '.DS_Store'), 'excluded\n')

  try {
    const first = await packageModel({ source, filesDir, outDir })
    const firstBytes = await fs.readFile(first.archivePath)
    const second = await packageModel({ source, filesDir, outDir })
    const secondBytes = await fs.readFile(second.archivePath)

    console.log(
      `[models] self-test archive ${first.manifest.archive} sha256 ${first.manifest.sha256} bytes ${first.manifest.bytes}`,
    )
    console.log(
      `[models] self-test archive ${second.manifest.archive} sha256 ${second.manifest.sha256} bytes ${second.manifest.bytes}`,
    )

    if (!firstBytes.equals(secondBytes)) {
      throw new Error('self-test archives differ between runs')
    }

    const names = tarNames(zstdDecompressSync(secondBytes))

    if (names.join(',') !== 'LICENSE,self-test.onnx') {
      throw new Error(`self-test archive entries are ${names.join(', ')}`)
    }

    console.log('[models] self-test ok')
  } finally {
    await fs.rm(path.join(filesDir, 'self-test.onnx'), { force: true })
    await fs.rm(path.join(filesDir, 'LICENSE'), { force: true })
    await fs.rm(path.join(filesDir, 'README.md'), { force: true })
    await fs.rm(path.join(filesDir, '.DS_Store'), { force: true })
    await fs.rm(path.join(outDir, 'self-test-test.tar.zst'), { force: true })
    await fs.rmdir(outDir).catch(() => {})
    await fs.rmdir(filesDir).catch(() => {})
    await fs.rmdir(path.dirname(filesDir)).catch(() => {})
    await fs.rmdir(root).catch(() => {})
  }
}

const current = process.argv[1]

if (current !== undefined && import.meta.url === pathToFileURL(current).href) {
  main().catch((error) => {
    console.error(`[models] ${error instanceof Error ? error.message : error}`)
    process.exitCode = 1
  })
}
