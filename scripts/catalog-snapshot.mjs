#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const BASE_URL = 'https://openrouter.ai'
const MAX_PAGES = 50
const ENDPOINT_BATCH_SIZE = 6
const SNAPSHOT_ROOT = path.join(ROOT, 'tests/fixtures/openrouter')

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function resolveUrl(value, currentUrl) {
  try {
    const url = new URL(value, currentUrl).toString()

    if (url === currentUrl) {
      return null
    }

    return url
  } catch {
    return null
  }
}

function cursorUrl(currentUrl, cursor) {
  try {
    const url = new URL(currentUrl)
    url.searchParams.set('cursor', cursor)

    return url.toString()
  } catch {
    return null
  }
}

function nextPageUrl(payload, currentUrl) {
  if (!isRecord(payload)) {
    return null
  }

  const links = payload.links

  if (isRecord(links) && isNonEmptyString(links.next)) {
    return resolveUrl(links.next, currentUrl)
  }

  const next = payload.next

  if (isNonEmptyString(next)) {
    return resolveUrl(next, currentUrl)
  }

  if (isRecord(next) && isNonEmptyString(next.cursor)) {
    return cursorUrl(currentUrl, next.cursor)
  }

  if (isNonEmptyString(payload.cursor)) {
    return cursorUrl(currentUrl, payload.cursor)
  }

  return null
}

async function fetchJson(url, label) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  })

  if (!res.ok) {
    throw new Error(`${label} HTTP ${res.status} ${res.statusText} for ${url}`)
  }

  return await res.json()
}

async function fetchAllModels(route) {
  const models = []
  let url = `${BASE_URL}${route}`

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const payload = await fetchJson(url, route)

    if (!isRecord(payload) || !Array.isArray(payload.data)) {
      throw new Error(`${route} returned no data array`)
    }

    models.push(...payload.data)

    const next = nextPageUrl(payload, url)

    if (next === null) {
      return models
    }

    url = next
  }

  throw new Error(`${route} returned more than ${MAX_PAGES} pages`)
}

function endpointFileName(modelId) {
  return `${modelId.replaceAll('/', '_')}-endpoints.json`
}

function endpointUrl(model) {
  const route = isNonEmptyString(model.endpoints)
    ? model.endpoints
    : `/api/v1/images/models/${model.id}/endpoints`

  if (route.startsWith('http://') || route.startsWith('https://')) {
    return route
  }

  return `${BASE_URL}${route}`
}

async function writeJson(filePath, value) {
  await fs.writeFile(filePath, JSON.stringify(value))
}

async function fetchImageEndpoint(outDir, model) {
  const label = `endpoints ${model.id}`
  const payload = await fetchJson(endpointUrl(model), label)

  if (!isRecord(payload)) {
    throw new Error(`${label} returned no object`)
  }

  await writeJson(path.join(outDir, endpointFileName(model.id)), payload)
}

async function fetchImageEndpoints(outDir, models) {
  const entries = models.filter((item) => {
    return isRecord(item) && isNonEmptyString(item.id)
  })

  for (let index = 0; index < entries.length; index += ENDPOINT_BATCH_SIZE) {
    const batch = entries.slice(index, index + ENDPOINT_BATCH_SIZE)

    await Promise.all(
      batch.map(async (model) => {
        await fetchImageEndpoint(outDir, model)
      }),
    )
  }

  return entries.length
}

const date = new Date().toISOString().slice(0, 10)
const outDir = path.join(SNAPSHOT_ROOT, `live-${date}`)
const videoModels = await fetchAllModels('/api/v1/videos/models')
const imageModels = await fetchAllModels('/api/v1/images/models')

await fs.mkdir(outDir, { recursive: true })
await writeJson(path.join(outDir, 'videos-models.json'), { data: videoModels })
await writeJson(path.join(outDir, 'images-models.json'), { data: imageModels })
const endpointCount = await fetchImageEndpoints(outDir, imageModels)

console.log(
  `[catalog-snapshot] wrote ${videoModels.length} video models, ${imageModels.length} image models, ${endpointCount} endpoint files to ${outDir}`,
)
