#!/usr/bin/env node
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const RUNNER = path.join(ROOT, 'tests/e2e/run.mjs')
const args = [RUNNER, '--case=perf/idle', '--width=1440']

/**
 * Measures idle style, layout and paint work for ten seconds per tab
 * against the production build. Chrome starts on its own unless E2E_CDP_PORT is set.
 */
const child = spawn(process.execPath, args, {
  cwd: ROOT,
  env: { ...process.env, E2E_SHARDS: '1' },
  stdio: 'inherit',
})

child.on('exit', (code) => {
  process.exit(code ?? 1)
})
