#!/usr/bin/env node
// Compares the pinned built-in model archives with the published release assets.
// Read only. Exits 1 on any mismatch or when the list cannot be read.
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
 * Owner, repo and tag shared by the pinned archive URLs.
 */
export function releaseRefFromArchives(pinned) {
  const first = pinned[0]

  if (first === undefined) {
    throw new Error('No pinned model archives')
  }

  const segments = new URL(first.archiveUrl).pathname.split('/').filter(Boolean)
  const [owner, repo, kind, download, tag] = segments

  if (kind !== 'releases' || download !== 'download' || tag === undefined) {
    throw new Error(`Cannot read the release from ${first.archiveUrl}`)
  }

  return { owner, repo, tag }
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

async function main() {
  register(new URL('./ts-resolve-hook.mjs', import.meta.url))
  const modelsUrl = new URL('../../src/core/models/builtin-models.ts', import.meta.url)
  const { BUILTIN_MODELS } = await import(modelsUrl.href)
  const ref = releaseRefFromArchives(BUILTIN_MODELS)
  const assets = await fetchReleaseAssets({ ref })
  const { isOk, lines } = comparePinnedToAssets(BUILTIN_MODELS, assets)

  for (const line of lines) {
    console.error(line)
  }

  if (isOk) {
    console.log(
      `verify-release: ${String(BUILTIN_MODELS.length)} pinned packs match ${ref.owner}/${ref.repo} ${ref.tag}`,
    )

    return 0
  }

  return 1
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
