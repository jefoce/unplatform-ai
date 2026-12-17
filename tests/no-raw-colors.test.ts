import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { toPosixRelative } from './helpers/paths'

const SRC_DIR = path.join(process.cwd(), 'src')
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx'])
const ALLOWED_PREFIXES = ['core/', 'server/']
const RAW_HEX = /#[0-9a-fA-F]{3,8}\b/
const RAW_FUNCTION = /rgba?\([^)]*\d/

const RAW_CLASS =
  /(?:bg|text|border|ring|fill|stroke|from|to|via|shadow|divide)-(?:white|black)(?:\/\d+)?/

/**
 * Source files under `src` that render UI.
 */
function sourceFiles(): string[] {
  return fs
    .readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' })
    .filter((file) => {
      return SOURCE_EXTENSIONS.has(path.extname(file))
    })
    .map(toPosixRelative)
}

function isAllowed(file: string): boolean {
  return ALLOWED_PREFIXES.some((prefix) => {
    return file.startsWith(prefix)
  })
}

function lineHasRawColor(line: string): boolean {
  if (line.includes('${')) {
    return false
  }

  return RAW_HEX.test(line) || RAW_FUNCTION.test(line) || RAW_CLASS.test(line)
}

function fileHasRawColor(file: string): boolean {
  const lines = fs.readFileSync(path.join(SRC_DIR, file), 'utf8').split('\n')

  return lines.some(lineHasRawColor)
}

describe('raw colors', () => {
  it('keeps color literals out of the component tree', () => {
    const offenders = sourceFiles().filter((file) => {
      if (isAllowed(file)) {
        return false
      }

      return fileHasRawColor(file)
    })

    expect(offenders).toEqual([])
  })
})
