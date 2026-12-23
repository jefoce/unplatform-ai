#!/usr/bin/env node
// Rebuilds the committed e2e timings baseline from the local ignored timings file.
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { parseTimings, mergeTimings } from '../tests/e2e/lib/shards.mjs'
import { ROOT } from './lib/root.mjs'

const LOCAL = path.join(ROOT, 'tests', 'e2e', '.timings.json')
const BASELINE = path.join(ROOT, 'tests', 'e2e', 'timings.json')
const CASE_GLOB = 'tests/e2e/cases/**/*.mjs'
const DEFAULT_WIDTHS = [1440]

function isCaseList(value) {
  return (
    Array.isArray(value) &&
    value.every((entry) => {
      return typeof entry?.run === 'function'
    })
  )
}

async function existingKeys() {
  const keys = new Set()

  for await (const relative of fs.glob(CASE_GLOB, { cwd: ROOT })) {
    const file = relative.split(path.sep).join('/')
    const loaded = await import(pathToFileURL(path.join(ROOT, file)).href)
    const entries = Object.values(loaded).find(isCaseList)

    if (entries === undefined) {
      throw new Error(`No case list in ${file}`)
    }

    const widths = Array.isArray(loaded.widths) ? loaded.widths : DEFAULT_WIDTHS

    for (const entry of entries) {
      for (const width of widths) {
        keys.add(`${String(width)}|${file}|${entry.name}`)
      }
    }
  }

  return keys
}

async function main() {
  const raw = await fs.readFile(LOCAL, 'utf8').catch(() => {
    throw new Error(`Missing local timings file ${path.relative(ROOT, LOCAL)}. Run pnpm e2e first.`)
  })
  const parsed = parseTimings(JSON.parse(raw))
  const known = await existingKeys()
  const kept = parsed.filter((row) => {
    return known.has(`${String(row.width)}|${row.file}|${row.case}`)
  })
  const baseline = mergeTimings([], kept)

  await fs.writeFile(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`)
  console.log(
    `e2e timings: wrote ${String(baseline.length)} rows to ${path.relative(ROOT, BASELINE)}, dropped ${String(parsed.length - kept.length)} stale rows`,
  )
}

main().catch((error) => {
  console.error(error.message)

  process.exit(1)
})
