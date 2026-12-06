#!/usr/bin/env node
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const RUNNER = path.join(ROOT, 'tests/e2e/run.mjs')
const args = [RUNNER, '--case=mask-reuse/drag-outline', '--width=1440']

/**
 * Measures mask drag frame time against the production build and keeps the
 * strict 16 ms p95 budget that the CI case relaxes to dropped frames.
 */
const child = spawn(process.execPath, args, {
  cwd: ROOT,
  env: { ...process.env, E2E_SHARDS: '1', E2E_PERF_STRICT: '1' },
  stdio: 'inherit',
})

child.on('exit', (code) => {
  process.exit(code ?? 1)
})
