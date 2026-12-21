import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  FILE_STORAGE_PATH,
  FILE_STORAGE_WARNING,
  KEYCHAIN_DENIED_TITLE,
  KEYCHAIN_FILE_COMPARE_FILE_BODY,
  KEYCHAIN_FILE_COMPARE_FILE_TITLE,
  KEYCHAIN_FILE_COMPARE_SYSTEM_BODY,
  KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE,
  KEYCHAIN_FILE_CONFIRM_LINE,
  KEYCHAIN_FILE_CONFIRM_TITLE,
  KEYCHAIN_FILE_STORAGE_LABEL,
  KEYCHAIN_KEEP_KEYCHAIN_LABEL,
  KEYCHAIN_README_URL,
  KEYCHAIN_RESTORE_BUTTON_LABEL,
  KEYCHAIN_SAVE_TO_FILE_LABEL,
  KEYCHAIN_STORAGE_HEADING,
  KEYCHAIN_SYSTEM_STORAGE_LABEL,
  KEYCHAIN_TRY_AGAIN_LABEL,
  KEYCHAIN_USE_FILE_CONFIRM_LABEL,
  KEYCHAIN_USE_FILE_LABEL,
  KEYCHAIN_WHY,
  keychainOsHint,
} from '@/core/keychain-copy'

const README = fs.readFileSync('README.md', 'utf8')

describe('README key storage', () => {
  it('has the heading the in-app help link points to', () => {
    expect(README).toContain(`## ${KEYCHAIN_STORAGE_HEADING}`)
    expect(KEYCHAIN_README_URL.endsWith('#where-your-keys-are-stored')).toBe(true)
  })

  it('matches the in-app keychain copy', () => {
    expect(README).toContain(KEYCHAIN_WHY)
    expect(README).toContain(FILE_STORAGE_WARNING)
    expect(README).toContain(`\`${FILE_STORAGE_PATH}\``)
    expect(README).toContain(KEYCHAIN_SYSTEM_STORAGE_LABEL)
    expect(README).toContain(KEYCHAIN_FILE_STORAGE_LABEL)
    expect(README).toContain(KEYCHAIN_DENIED_TITLE)
    expect(README).toContain(KEYCHAIN_TRY_AGAIN_LABEL)
    expect(README).toContain(KEYCHAIN_USE_FILE_LABEL)
    expect(README).toContain(KEYCHAIN_SAVE_TO_FILE_LABEL)
    expect(README).toContain(KEYCHAIN_RESTORE_BUTTON_LABEL)
    expect(README).toContain(keychainOsHint('darwin'))
    expect(README).toContain(keychainOsHint('linux'))
    expect(README).toContain(keychainOsHint('win32'))
  })

  it('describes the file warning dialog in the key storage section', () => {
    const start = README.indexOf(`## ${KEYCHAIN_STORAGE_HEADING}`)
    const end = README.indexOf('## Costs and privacy')
    const section = README.slice(start, end)

    expect(section).toContain(KEYCHAIN_FILE_CONFIRM_TITLE)
    expect(section).toContain(KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE)
    expect(section).toContain(KEYCHAIN_FILE_COMPARE_SYSTEM_BODY)
    expect(section).toContain(KEYCHAIN_FILE_COMPARE_FILE_TITLE)
    expect(section).toContain(KEYCHAIN_FILE_COMPARE_FILE_BODY)
    expect(section).toContain(KEYCHAIN_FILE_CONFIRM_LINE)
    expect(section).toContain(KEYCHAIN_KEEP_KEYCHAIN_LABEL)
    expect(section).toContain(KEYCHAIN_USE_FILE_CONFIRM_LABEL)
    expect(section).toContain(FILE_STORAGE_PATH)
  })

  it('does not mention buying anything in the key storage section', () => {
    const start = README.indexOf(`## ${KEYCHAIN_STORAGE_HEADING}`)
    const end = README.indexOf('## Costs and privacy')
    const section = README.slice(start, end)

    expect(section.toLowerCase()).not.toContain('buy')
  })
})
