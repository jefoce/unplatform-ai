import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const SRC_DIR = path.join(process.cwd(), 'src')
const SERVER_DIR = path.join(SRC_DIR, 'server')
const APP_DIR = path.join(SRC_DIR, 'app')

const CLIENT_DIRS = ['features', 'ui', 'lib'].map((name) => {
  return path.join(SRC_DIR, name)
})

const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g
const CLIENT_MARKER = /^['"]use client['"]/m

/**
 * Lists .ts and .tsx files under dir, relative to it.
 */
function codeFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return []
  }

  return fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((file) => {
    return file.endsWith('.ts') || file.endsWith('.tsx')
  })
}

/**
 * Only app files marked as client run in the webview.
 */
function appClientFiles(): string[] {
  return codeFiles(APP_DIR).filter((file) => {
    return CLIENT_MARKER.test(fs.readFileSync(path.join(APP_DIR, file), 'utf8'))
  })
}

function clientFiles(): string[] {
  const files: string[] = []

  for (const dir of CLIENT_DIRS) {
    for (const file of codeFiles(dir)) {
      files.push(path.join(dir, file))
    }
  }

  for (const file of appClientFiles()) {
    files.push(path.join(APP_DIR, file))
  }

  return files
}

/**
 * True when the specifier reaches the server tree or a runtime the webview lacks.
 */
function isForbidden(specifier: string, file: string): boolean {
  if (specifier.startsWith('node:')) {
    return true
  }

  if (specifier === '@napi-rs/keyring' || specifier.startsWith('@napi-rs/keyring/')) {
    return true
  }

  if (specifier === '@/server' || specifier.startsWith('@/server/')) {
    return true
  }

  if (!specifier.startsWith('.')) {
    return false
  }

  const target = path.resolve(path.dirname(file), specifier)

  return target === SERVER_DIR || target.startsWith(SERVER_DIR + path.sep)
}

function importsOf(source: string): string[] {
  const specifiers: string[] = []

  for (const match of source.matchAll(SPECIFIER)) {
    specifiers.push(match[1] ?? '')
  }

  return specifiers
}

describe('client boundaries', () => {
  it('never imports server code, the keychain or a Node builtin', () => {
    const offenders: string[] = []

    for (const file of clientFiles()) {
      const source = fs.readFileSync(file, 'utf8')

      for (const specifier of importsOf(source)) {
        if (!isForbidden(specifier, file)) {
          continue
        }

        offenders.push(`${path.relative(process.cwd(), file)} imports ${specifier}`)
      }
    }

    expect(offenders).toEqual([])
  })
})
