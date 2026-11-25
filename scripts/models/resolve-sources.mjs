#!/usr/bin/env node
// Resolves unresolved sources.json entries against Hugging Face and fills
// the commit, file URLs, sizes and sha256 values. Run --help for the flags.
import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HUB_URL = 'https://huggingface.co'
const SOURCES_FILE = 'sources.json'
const COMMIT_PATTERN = /^[0-9a-f]{40}$/u
const LFS_OID_PATTERN = /^[0-9a-f]{64}$/u
const REVISION_LENGTH = 7

/**
 * Parses flags into options.
 * `--only` takes every id until the next flag.
 */
function parseArgs(params) {
  const { argv } = params
  const options = {
    only: null,
    isDryRun: false,
    dir: path.dirname(fileURLToPath(import.meta.url)),
    help: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]

    if (argument === '--dry-run') {
      options.isDryRun = true
      continue
    }

    if (argument === '--help' || argument === '-h') {
      options.help = true
      continue
    }

    if (argument === '--only') {
      const ids = []

      while (index + 1 < argv.length && !argv[index + 1].startsWith('--')) {
        index += 1
        ids.push(argv[index])
      }

      if (ids.length === 0) {
        throw new Error('--only needs a model id')
      }

      options.only = ids
      continue
    }

    if (argument.startsWith('--only=')) {
      options.only = [inlineValue(argument, '--only')]
      continue
    }

    if (argument === '--dir') {
      options.dir = valueAfter(argv, index, argument)
      index += 1
      continue
    }

    if (argument.startsWith('--dir=')) {
      options.dir = inlineValue(argument, '--dir')
      continue
    }

    throw new Error(`unknown argument ${argument}`)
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
  console.log(`Usage: node scripts/models/resolve-sources.mjs [--only <id>...] [--dry-run] [--dir <path>]

  --only <id>...  Resolve only the named ids
  --dry-run       Print the planned changes, write nothing
  --dir <path>    Folder with sources.json, default the script folder
  --help          Show this text`)
}

/**
 * Resolves every selected entry and writes sources.json once.
 * One failing entry does not stop the run.
 */
export async function resolveSources(params) {
  const {
    sources,
    file = null,
    only = null,
    isDryRun = false,
    fetcher = fetch,
    download = downloadToFile,
    tempPath = tempFilePath,
    remove = removeFile,
    writeSources = writeSourcesFile,
    log = console.log,
  } = params
  const { selected, missing } = selectSources({ sources, only })
  const changed = []
  const failed = []
  const noFiles = []

  for (const id of missing) {
    failed.push(id)
    log(`[resolve] ${id} FAILED not in ${SOURCES_FILE}`)
  }

  for (const source of selected) {
    const files = Array.isArray(source.files) ? source.files : []

    if (files.length === 0) {
      log(noFilesMessage({ id: source.id, repo: source.repo }))
      noFiles.push(source.id)

      if (!isDryRun) {
        failed.push(source.id)
      }

      continue
    }

    try {
      const didChange = await resolveSource({
        source,
        isDryRun,
        fetcher,
        download,
        tempPath,
        remove,
        log,
      })

      if (didChange) {
        changed.push(source.id)
      }
    } catch (error) {
      failed.push(source.id)
      log(`[resolve] ${source.id} FAILED ${messageOf(error)}`)
    }
  }

  if (isDryRun && noFiles.length > 0) {
    log(`[resolve] ${noFiles.length} source(s) have no files pinned`)
  }

  if (!isDryRun && changed.length > 0) {
    await writeSources({ sources, file })
  }

  return { changed, failed }
}

function selectSources(params) {
  const { sources, only } = params
  const unresolved = sources.filter((source) => {
    return source.resolved !== true && typeof source.repo === 'string' && source.repo !== ''
  })

  if (only === null) {
    return { selected: unresolved, missing: [] }
  }

  const missing = only.filter((id) => {
    return !sources.some((source) => source.id === id)
  })
  const selected = unresolved.filter((source) => {
    return only.includes(source.id)
  })

  return { selected, missing }
}

/**
 * Builds the message for a source with no pinned files.
 * The discover term is the repo name without the owner and `-onnx`.
 */
function noFilesMessage(params) {
  const { id, repo } = params
  const name = repo.slice(repo.indexOf('/') + 1)
  const term = name.replace(/-onnx$/u, '')

  return `[resolve] ${id} no files pinned. Run: node scripts/models/package-models.mjs --discover ${term} and add files[].path to sources.json`
}

async function resolveSource(params) {
  const { source, isDryRun, fetcher, download, tempPath, remove, log } = params
  const commit = await readCommit({ repo: source.repo, fetcher })
  const tree = await readTree({ repo: source.repo, commit, fetcher })
  const revision = commit.slice(0, REVISION_LENGTH)
  const resolved = []
  const files = Array.isArray(source.files) ? source.files : []

  reportExtraSiblings({ id: source.id, source, tree, log })

  for (const file of files) {
    const entry = tree.get(file.path)

    if (entry === undefined) {
      throw new Error(`unknown path ${file.path}`)
    }

    const { size, lfs } = entry

    if (lfs !== null && lfs.size !== null && lfs.size !== size) {
      throw new Error(`${file.path} has lfs size ${lfs.size}, tree lists ${size}`)
    }

    const url = `${HUB_URL}/${source.repo}/resolve/${commit}/${file.path}`

    if (isDryRun && lfs !== null) {
      log(`[resolve] ${source.id} would use lfs ${file.path} ${size} ${shortSha(lfs.oid)}`)
      continue
    }

    if (isDryRun) {
      log(`[resolve] ${source.id} would download ${file.path} ${size} bytes`)
      continue
    }

    if (lfs !== null) {
      resolved.push({ path: file.path, url, bytes: size, sha256: lfs.oid })
      log(`[resolve] ${source.id} ${file.path} lfs ${size} ${shortSha(lfs.oid)}`)
      continue
    }

    const target = tempPath({ id: source.id, name: path.basename(file.path) })

    try {
      const result = await download({ url, target, fetcher })

      if (result.bytes !== size) {
        throw new Error(`${file.path} has ${result.bytes} bytes, tree lists ${size}`)
      }

      resolved.push({ path: file.path, url, bytes: result.bytes, sha256: result.sha256 })
      log(
        `[resolve] ${source.id} ${file.path} downloaded ${result.bytes} ${shortSha(result.sha256)}`,
      )
    } finally {
      await remove(target)
    }
  }

  if (isDryRun) {
    log(`[resolve] ${source.id} would set ${source.repo}@${revision}`)
    return false
  }

  source.commit = commit
  source.revision = revision
  source.resolved = true
  source.files = resolved

  log(`[resolve] ${source.id} resolved ${source.repo}@${revision} ${resolved.length} file(s)`)

  return true
}

function reportExtraSiblings(params) {
  const { id, source, tree, log } = params
  const files = Array.isArray(source.files) ? source.files : []
  const listed = new Set(
    files.map((file) => {
      return file.path
    }),
  )

  for (const [entryPath, entry] of tree) {
    if (listed.has(entryPath)) {
      continue
    }

    const isSibling = files.some((file) => {
      return entryPath.startsWith(file.path)
    })

    if (isSibling) {
      log(`[resolve] ${id} extra sibling ${entryPath} ${entry.size}`)
    }
  }
}

async function readCommit(params) {
  const { repo, fetcher } = params
  const data = await readJson({ url: `${HUB_URL}/api/models/${repo}/revision/main`, fetcher })
  const sha = isRecord(data) ? data.sha : undefined

  if (typeof sha !== 'string' || !COMMIT_PATTERN.test(sha)) {
    throw new Error(`no commit sha for ${repo}`)
  }

  return sha
}

async function readTree(params) {
  const { repo, commit, fetcher } = params
  const url = `${HUB_URL}/api/models/${repo}/tree/${commit}?recursive=1`
  const data = await readJson({ url, fetcher })

  if (!Array.isArray(data)) {
    throw new Error(`no tree listing for ${repo}`)
  }

  const entries = new Map()

  for (const entry of data) {
    if (!isRecord(entry) || entry.type !== 'file') {
      continue
    }

    if (typeof entry.path !== 'string' || !Number.isInteger(entry.size)) {
      throw new Error(`bad tree entry for ${repo}`)
    }

    entries.set(entry.path, { size: entry.size, lfs: readLfs(entry.lfs) })
  }

  return entries
}

/**
 * Reads the LFS hash and size from a tree entry.
 * A missing or malformed oid keeps the file on the download path.
 */
function readLfs(value) {
  if (!isRecord(value)) {
    return null
  }

  const { oid, size } = value

  if (typeof oid !== 'string' || !LFS_OID_PATTERN.test(oid)) {
    return null
  }

  return { oid, size: Number.isInteger(size) ? size : null }
}

async function readJson(params) {
  const { url, fetcher } = params
  const response = await fetcher(url)

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`)
  }

  return response.json()
}

/**
 * Streams one URL to a temp file and hashes it in the same pass.
 */
async function downloadToFile(params) {
  const { url, target, fetcher = fetch } = params
  const response = await fetcher(url)

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`)
  }

  if (response.body === null) {
    throw new Error(`download has no body for ${url}`)
  }

  const hash = createHash('sha256')
  let bytes = 0
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length
      hash.update(chunk)
      callback(null, chunk)
    },
  })

  await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(target))

  return { bytes, sha256: hash.digest('hex') }
}

function tempFilePath(params) {
  const { id, name } = params

  return path.join(os.tmpdir(), `resolve-${process.pid}-${randomUUID()}-${id}-${name}`)
}

async function removeFile(file) {
  await fs.rm(file, { force: true })
}

async function writeSourcesFile(params) {
  const { sources, file } = params

  if (file === null) {
    throw new Error(`no ${SOURCES_FILE} path`)
  }

  await fs.writeFile(file, `${JSON.stringify({ models: sources }, null, 2)}\n`)
}

async function loadSources(file) {
  const data = JSON.parse(await fs.readFile(file, 'utf8'))

  if (!isRecord(data) || !Array.isArray(data.models)) {
    throw new Error(`${SOURCES_FILE} needs a models array`)
  }

  return data.models
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function shortSha(hash) {
  return `${hash.slice(0, 8)}...`
}

async function main(params = {}) {
  const { argv = process.argv.slice(2) } = params
  const options = parseArgs({ argv })

  if (options.help) {
    printHelp()
    return
  }

  const file = path.join(options.dir, SOURCES_FILE)
  const sources = await loadSources(file)
  const result = await resolveSources({
    sources,
    file,
    only: options.only,
    isDryRun: options.isDryRun,
  })

  if (options.isDryRun) {
    console.log('[resolve] dry run, sources.json not written')
  }

  if (result.failed.length > 0) {
    console.error(`[resolve] ${result.failed.length} source(s) failed`)
    process.exitCode = 1
  }
}

const current = process.argv[1]

if (current !== undefined && import.meta.url === pathToFileURL(current).href) {
  main().catch((error) => {
    console.error(`[resolve] ${messageOf(error)}`)
    process.exitCode = 1
  })
}
