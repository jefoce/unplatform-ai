#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const SCHEMAS = path.join(ROOT, 'src-tauri', 'gen', 'schemas')

function listFiles(dir) {
  const files = []

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      files.push(...listFiles(full))
    } else if (entry.isFile()) {
      files.push(full)
    }
  }

  return files
}

function snapshot(dir) {
  const files = new Map()

  for (const full of listFiles(dir)) {
    files.set(path.relative(dir, full), fs.readFileSync(full))
  }

  return files
}

function restore(dir, files) {
  for (const [rel, data] of files) {
    const full = path.join(dir, rel)
    const current = fs.existsSync(full) ? fs.readFileSync(full) : null

    if (current === null || !current.equals(data)) {
      fs.mkdirSync(path.dirname(full), { recursive: true })
      fs.writeFileSync(full, data)
    }
  }

  for (const full of listFiles(dir)) {
    if (!files.has(path.relative(dir, full))) {
      fs.rmSync(full, { force: true })
    }
  }
}

const before = snapshot(SCHEMAS)
const extra = process.argv.slice(2)
const result = spawnSync(
  process.execPath,
  [
    'scripts/build-lock.mjs',
    'tauri',
    'build',
    '--bundles',
    'app',
    ...extra,
    '--config',
    'src-tauri/tauri.test.conf.json',
    '--',
    '--profile',
    'e2e',
  ],
  { cwd: ROOT, stdio: 'inherit' },
)

restore(SCHEMAS, before)

if (result.error) {
  console.error(`[desktop-test-build] ${result.error.message}`)
}

process.exitCode = result.status ?? 1
