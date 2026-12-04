#!/usr/bin/env node
import { spawn } from 'node:child_process'
import path from 'node:path'

const ROOT = path.join(import.meta.dirname, '..')

const child = spawn(process.execPath, ['scripts/e2e-serial.mjs', '--case=real-upscale'], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, E2E_REAL_UPSCALE: '1' },
})

child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
