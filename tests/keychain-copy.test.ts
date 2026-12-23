import { describe, expect, it } from 'vitest'

import {
  FILE_STORAGE_PATH,
  FILE_STORAGE_WARNING,
  KEYCHAIN_FILE_COMPARE_FILE_BODY,
  KEYCHAIN_FILE_COMPARE_FILE_TITLE,
  KEYCHAIN_FILE_COMPARE_SYSTEM_BODY,
  KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE,
  KEYCHAIN_FILE_CONFIRM_LINE,
  KEYCHAIN_FILE_CONFIRM_TITLE,
  KEYCHAIN_FILE_PATH_COPIED,
  KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE,
  KEYCHAIN_KEEP_KEYCHAIN_LABEL,
  KEYCHAIN_README_URL,
  KEYCHAIN_RESTORE_BODY,
  KEYCHAIN_USE_FILE_CONFIRM_LABEL,
  KEYCHAIN_WHY,
  keychainOsHint,
  keychainRemoveTitle,
  keychainRestoreTitle,
  keychainStorageDetail,
} from '@/core/keychain-copy'

describe('keychain copy', () => {
  it('pins the file warning dialog copy', () => {
    expect(KEYCHAIN_FILE_CONFIRM_TITLE).toBe('Store keys in a file?')
    expect(KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE).toBe('System keychain')

    expect(KEYCHAIN_FILE_COMPARE_SYSTEM_BODY).toBe(
      "Encrypted by your OS. Other apps can't read it.",
    )

    expect(KEYCHAIN_FILE_COMPARE_FILE_TITLE).toBe('File')

    expect(KEYCHAIN_FILE_COMPARE_FILE_BODY).toBe(
      'Not encrypted. Any app running as you can read it.',
    )

    expect(KEYCHAIN_FILE_CONFIRM_LINE).toBe(
      "Choose this only if you don't want to allow keychain access.",
    )

    expect(KEYCHAIN_KEEP_KEYCHAIN_LABEL).toBe('Keep keychain')
    expect(KEYCHAIN_USE_FILE_CONFIRM_LABEL).toBe('Use a file')
    expect(KEYCHAIN_FILE_PATH_COPIED).toBe('Path copied')
  })

  it('pins the file storage warning and path', () => {
    expect(FILE_STORAGE_WARNING).toBe(
      "Keys in a file aren't encrypted. Any app or script running under your user account can read them. Use this only if you don't want to give Unplatform AI keychain access.",
    )

    expect(FILE_STORAGE_PATH).toBe('~/.unplatform-ai/secrets.json')
    expect(KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE).toContain('No system keyring')
    expect(KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE).toContain(FILE_STORAGE_PATH)
    expect(KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE).toContain(FILE_STORAGE_WARNING)
  })

  it('pins the explanation and restore copy', () => {
    expect(KEYCHAIN_WHY).toBe(
      'Your system keychain is the most secure place for API keys. On macOS and Windows they never touch a plain file.',
    )

    expect(KEYCHAIN_RESTORE_BODY).toBe(
      'Unplatform AI found keys saved earlier in your Keychain (or Credential Manager or keyring):',
    )

    expect(KEYCHAIN_README_URL).toBe(
      'https://github.com/jefoce/unplatform-ai/blob/HEAD/README.md#where-your-keys-are-stored',
    )

    expect(keychainRemoveTitle('API key')).toBe('Remove API key?')
  })

  it('names the keychain per OS', () => {
    expect(keychainRestoreTitle('darwin')).toBe('Restore keys from your Keychain?')
    expect(keychainRestoreTitle('win32')).toBe('Restore keys from your Credential Manager?')
    expect(keychainRestoreTitle('linux')).toBe('Restore keys from your keyring?')
    expect(keychainStorageDetail('darwin')).toBe('macOS Keychain')
    expect(keychainStorageDetail('win32')).toBe('Windows Credential Manager')
    expect(keychainStorageDetail('linux')).toBe('Linux Secret Service')
  })

  it('describes the OS dialog per platform', () => {
    const mac = keychainOsHint('darwin')

    expect(mac).toContain('Always Allow')
    expect(mac).toContain("macOS asks again after an app update, because the app isn't notarized.")
    expect(mac.toLowerCase()).not.toContain('buy')
    expect(keychainOsHint('linux')).toBe('Your keyring may ask to unlock.')
    expect(keychainOsHint('win32')).toBe('Credential Manager never prompts.')
  })
})
