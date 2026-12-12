#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

/**
 * The production CSP has no unsafe-eval, so a runtime eval lands on the error
 * boundary. This scan fails the build when a callable eval enters a chunk.
 */
const BUILD_DIRS = ['.next/static', '.next/server']
const CHUNK_EXTENSIONS = new Set(['.js', '.mjs', '.cjs'])

const PATTERNS = [
  { name: 'new Function', regex: /\bnew\s+Function\s*\(/gu },
  { name: 'Function call', regex: /(?<![\w$.])(?<!new\s)Function\s*\(/gu },
  { name: 'eval call', regex: /(?<![\w$])eval\s*\(/gu },
  { name: 'setTimeout string', regex: /\bsetTimeout\s*\(\s*['"`]/gu },
]

/**
 * Every dynamic code hit in one chunk.
 * A hit carries the pattern name and the surrounding text.
 */
export function scanDynamicCode(text) {
  const hits = []

  for (const pattern of PATTERNS) {
    for (const match of text.matchAll(pattern.regex)) {
      const start = match.index ?? 0

      hits.push({
        kind: pattern.name,
        offset: start,
        code: text.slice(start, start + 160),
        snippet: text.slice(Math.max(0, start - 60), start + 100),
      })
    }
  }

  return hits.sort((left, right) => {
    return left.offset - right.offset
  })
}

/**
 * True when the app wires zod jitless for both the server and the client.
 * The zod allowsEval probe stays in the chunk, so the entry wiring is the proof.
 */
export function zodJitlessConfigured(root) {
  const readConfig = readText(path.join(root, 'src/lib/zod-jitless.ts'))
  const readServer = readText(path.join(root, 'src/instrumentation.ts'))
  const readClient = readText(path.join(root, 'src/instrumentation-client.ts'))

  return (
    /jitless:\s*true/u.test(readConfig) &&
    readServer.includes('@/lib/zod-jitless') &&
    readClient.includes('@/lib/zod-jitless')
  )
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

const ALLOWED = [
  {
    name: 'lodash root',
    reason: 'lodash-es _root.js uses Function only when globalThis and self are both missing',
    matches(hit) {
      return /^Function\(\s*['"]return this['"]\s*\)/u.test(hit.code)
    },
    isEnabled() {
      return true
    },
  },
  {
    name: 'zod allowsEval',
    reason:
      'zod v4 allowsEval probe, skipped because z.config({ jitless: true }) runs at app entry',
    matches(hit) {
      return /^Function\(\s*(['"])\1/u.test(hit.code)
    },
    isEnabled(context) {
      return context.isZodJitlessConfigured
    },
  },
]

/**
 * Splits hits into allowed and blocked for the current source tree.
 */
export function classifyHits(hits, context) {
  const allowed = []
  const blocked = []

  for (const hit of hits) {
    const entry = ALLOWED.find((allowedHit) => {
      return allowedHit.matches(hit)
    })

    if (entry !== undefined && entry.isEnabled(context)) {
      allowed.push({ ...hit, allow: entry.name })
      continue
    }

    blocked.push({
      ...hit,
      allow: entry?.name,
      reason:
        entry === undefined
          ? 'no allowlist entry'
          : 'allowlist entry disabled, jitless entry points are not wired',
    })
  }

  return { allowed, blocked }
}

function chunkFiles(dir) {
  if (!fs.existsSync(dir)) {
    return []
  }

  return fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).flatMap((entry) => {
    const file = path.join(dir, entry)

    if (!CHUNK_EXTENSIONS.has(path.extname(file)) || !fs.statSync(file).isFile()) {
      return []
    }

    return [file]
  })
}

/**
 * Scans every client and server chunk under `.next`.
 * Returns the blocked hits and the count of allowed hits.
 */
export function checkBuild(root) {
  const context = { isZodJitlessConfigured: zodJitlessConfigured(root) }
  const hits = []

  for (const buildDir of BUILD_DIRS) {
    for (const file of chunkFiles(path.join(root, buildDir))) {
      const text = fs.readFileSync(file, 'utf8')

      for (const hit of scanDynamicCode(text)) {
        hits.push({ ...hit, file: path.relative(root, file) })
      }
    }
  }

  return { ...classifyHits(hits, context), context }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { allowed, blocked, context } = checkBuild(ROOT)

  for (const hit of blocked) {
    console.error(
      `BLOCKED EVAL ${hit.file} ${hit.kind} (${hit.reason})\n  ${hit.snippet.replace(/\s+/gu, ' ')}`,
    )
  }

  if (blocked.length > 0) {
    process.exit(1)
  }

  console.log(
    `[check-eval] no callable eval in the chunks (${String(allowed.length)} allowlisted, zod jitless ${context.isZodJitlessConfigured ? 'wired' : 'missing'})`,
  )
}
