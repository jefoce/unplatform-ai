#!/usr/bin/env node
// Compares the pinned built-in model archives and the MLX engine with the published release assets.
// Read only. Exits 1 on any mismatch or when the list cannot be read.
import { readFile } from 'node:fs/promises'
import { register } from 'node:module'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

const ReleaseAssetSchema = z
  .object({
    name: z.string(),
    size: z.number(),
    digest: z.string().nullish(),
  })
  .loose()

const ReleaseSchema = z
  .object({
    assets: z.array(ReleaseAssetSchema),
  })
  .loose()

/**
 * File name of a pinned archive URL.
 */
export function assetNameOf(archiveUrl) {
  const name = archiveUrl.split('/').at(-1)

  if (name === undefined || name === '') {
    throw new Error(`Cannot read the archive name from ${archiveUrl}`)
  }

  return name
}

/**
 * Owner, repo and tag from one pinned archive URL.
 */
export function releaseRefFromArchive(archiveUrl) {
  const segments = new URL(archiveUrl).pathname.split('/').filter(Boolean)
  const [owner, repo, kind, download, tag, ...rest] = segments

  if (
    owner === undefined ||
    repo === undefined ||
    kind !== 'releases' ||
    download !== 'download' ||
    tag === undefined ||
    rest.length !== 1
  ) {
    throw new Error(`Cannot read the release from ${archiveUrl}`)
  }

  return { owner, repo, tag }
}

/**
 * Owner, repo and tag shared by the pinned archive URLs.
 */
export function releaseRefFromArchives(pinned) {
  const first = pinned[0]

  if (first === undefined) {
    throw new Error('No pinned model archives')
  }

  return releaseRefFromArchive(first.archiveUrl)
}

/**
 * Unique release refs in first-seen order.
 */
export function releaseRefsFromArchives(pinned) {
  const seen = new Map()

  for (const item of pinned) {
    const ref = releaseRefFromArchive(item.archiveUrl)
    const key = `${ref.owner}/${ref.repo}/${ref.tag}`

    if (!seen.has(key)) {
      seen.set(key, ref)
    }
  }

  return [...seen.values()]
}

function groupPinsByRef(pinned) {
  const groups = new Map()

  for (const item of pinned) {
    const ref = releaseRefFromArchive(item.archiveUrl)
    const key = `${ref.owner}/${ref.repo}/${ref.tag}`
    const group = groups.get(key)

    if (group === undefined) {
      groups.set(key, { ref, pins: [item] })
      continue
    }

    group.pins.push(item)
  }

  return [...groups.values()]
}

export function digestShaOf(digest) {
  if (typeof digest !== 'string') {
    return null
  }

  if (!digest.startsWith('sha256:')) {
    return null
  }

  return digest.slice('sha256:'.length)
}

/**
 * Lines for every pin that does not match the published asset list.
 */
export function comparePinnedToAssets(pinned, assets) {
  const byName = new Map(
    assets.map((asset) => {
      return [asset.name, asset]
    }),
  )
  const lines = []

  for (const model of pinned) {
    const name = assetNameOf(model.archiveUrl)
    const asset = byName.get(name)

    if (asset === undefined) {
      lines.push(`${model.id}: ${name} is not published`)
      continue
    }

    if (asset.size !== model.archiveBytes) {
      lines.push(
        `${model.id}: ${name} has ${String(asset.size)} bytes, pinned ${String(model.archiveBytes)}`,
      )
    }

    const sha256 = digestShaOf(asset.digest)

    if (sha256 === null) {
      lines.push(`${model.id}: ${name} has no sha256 in the release list`)
      continue
    }

    if (sha256 !== model.archiveSha256) {
      lines.push(`${model.id}: ${name} sha256 ${sha256}, pinned ${model.archiveSha256}`)
    }
  }

  return { isOk: lines.length === 0, lines }
}

export async function fetchReleaseAssets(params) {
  const { ref } = params
  const fetchImpl = params.fetchImpl ?? fetch
  const url = `https://api.github.com/repos/${ref.owner}/${ref.repo}/releases/tags/${ref.tag}`
  const response = await fetchImpl(url, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'unplatform-ai-verify-release',
    },
  })

  if (!response.ok) {
    throw new Error(
      `GitHub answered ${String(response.status)} for ${ref.owner}/${ref.repo} ${ref.tag}`,
    )
  }

  const parsed = ReleaseSchema.safeParse(await response.json())

  if (!parsed.success) {
    throw new Error('The GitHub release list did not match the expected shape')
  }

  return parsed.data.assets
}

/**
 * Checks every pinned archive against the release its URL points at.
 */
export async function verifyPins(pinned, fetchImpl) {
  const lines = []

  for (const group of groupPinsByRef(pinned)) {
    const assets = await fetchReleaseAssets({ ref: group.ref, fetchImpl })
    const result = comparePinnedToAssets(group.pins, assets)

    lines.push(...result.lines)
  }

  return { isOk: lines.length === 0, lines }
}

const MLX_ENGINE_RELEASES = 'https://github.com/jefoce/unplatform-ai-mlx/releases'

/**
 * The MLX engine this app version installs. Without a link the Download button has nothing to get.
 */
export function mlxEnginePin(release) {
  const { archiveUrl, archiveBytes, archiveSha256, version } = release

  if (archiveUrl === null) {
    throw new Error(
      `MLX engine ${version} has no release link. Copy engine-release.json from its published release`,
    )
  }

  const name = `unplatform-ai-mlx-${version}-macos-arm64.tar.gz`
  const expected = `${MLX_ENGINE_RELEASES}/download/v${version}/${name}`

  if (archiveUrl !== expected) {
    throw new Error(`MLX engine ${version} has the link ${archiveUrl}, expected ${expected}`)
  }

  return { id: 'mlx-engine', archiveUrl, archiveBytes, archiveSha256 }
}

async function main() {
  register(new URL('./ts-resolve-hook.mjs', import.meta.url))
  const modelsUrl = new URL('../../src/core/models/builtin-models.ts', import.meta.url)
  const enginesUrl = new URL('../../src/core/engines/engine-pack.ts', import.meta.url)
  const [{ BUILTIN_MODELS }, { ENGINE_PACKS }] = await Promise.all([
    import(modelsUrl.href),
    import(enginesUrl.href),
  ])
  const engineUrl = new URL('../../src/core/mlx/engine-release.json', import.meta.url)
  const engine = mlxEnginePin(JSON.parse(await readFile(engineUrl, 'utf8')))
  const pinned = [...BUILTIN_MODELS, ...ENGINE_PACKS, engine]
  let isOk = true

  for (const group of groupPinsByRef(pinned)) {
    const assets = await fetchReleaseAssets({ ref: group.ref })
    const result = comparePinnedToAssets(group.pins, assets)

    for (const line of result.lines) {
      console.error(line)
    }

    if (result.isOk) {
      console.log(
        `verify-release: ${String(group.pins.length)} pinned packs match ${group.ref.owner}/${group.ref.repo} ${group.ref.tag}`,
      )
      continue
    }

    isOk = false
  }

  return isOk ? 0 : 1
}

const invokedPath = process.argv[1]

if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  main()
    .then((code) => {
      process.exitCode = code
    })
    .catch((error) => {
      console.error(`verify-release: ${error.message}`)
      process.exitCode = 1
    })
}
