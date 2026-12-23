import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = path.resolve('scripts/check-old-names.mjs')
const OLD_NAME = ['cheap', 'field'].join('')
const OLD_ENV = ['C', 'F', '_'].join('')
const roots: string[] = []

function makeRepo(files: Record<string, Buffer | string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'old-names-'))

  roots.push(root)
  fs.mkdirSync(path.join(root, 'scripts'))
  fs.mkdirSync(path.join(root, '.github'))
  fs.copyFileSync(SCRIPT, path.join(root, 'scripts', 'check-old-names.mjs'))
  fs.writeFileSync(path.join(root, '.github', 'old-names-allowlist.txt'), '# none\n')

  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, name)

    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }

  execFileSync('git', ['init', '-q'], { cwd: root })
  execFileSync('git', ['add', '.'], { cwd: root })

  return root
}

function runCheck(root: string) {
  return spawnSync(process.execPath, ['scripts/check-old-names.mjs'], {
    cwd: root,
    encoding: 'utf8',
  })
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

describe('check-old-names binary files', () => {
  it('skips a PNG fixture that holds the pattern bytes', () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from(`binary ${OLD_NAME} bytes`),
    ])

    const root = makeRepo({ 'docs/images/screenshot.png': png })
    const result = runCheck(root)

    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('no old names')
  })

  it('skips a NUL byte binary with a text extension', () => {
    const root = makeRepo({ 'data/blob.txt': Buffer.from(`prefix\0${OLD_NAME}`) })
    const result = runCheck(root)

    expect(result.status, result.stderr).toBe(0)
  })

  it('still fails for the same text in a markdown file', () => {
    const root = makeRepo({ 'docs/note.md': `mentions ${OLD_NAME} here\n` })
    const result = runCheck(root)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('docs/note.md:1: old product name')
  })
})

describe('check-old-names provider env prefix', () => {
  it('does not flag the CF_HDROP clipboard format constant', () => {
    const root = makeRepo({
      'src-tauri/src/clipboard.rs': [
        'use windows_sys::Win32::System::Ole::CF_HDROP;',
        'if unsafe { SetClipboardData(u32::from(CF_HDROP), handle) }.is_null() {}',
      ].join('\n'),
    })

    const result = runCheck(root)

    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('no old names')
  })

  it('still flags process.env access to an old env prefix', () => {
    const root = makeRepo({
      'scripts/demo.mjs': `if (process.env.${OLD_ENV}PREPARED !== '1') return false\n`,
    })

    const result = runCheck(root)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('scripts/demo.mjs:1: provider env prefix')
  })

  it('still flags a shell assignment to an old env prefix', () => {
    const root = makeRepo({
      'docs/setup.md': `Run with ${OLD_ENV}DESKTOP=1 before launch\n`,
    })

    const result = runCheck(root)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('docs/setup.md:1: provider env prefix')
  })
})
