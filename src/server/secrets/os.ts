import 'server-only'

/**
 * OS used for keychain copy and Linux file fallback. E2E may override it.
 */
export function secretsOs(): NodeJS.Platform {
  if (process.env.E2E === '1') {
    const mocked = process.env.E2E_MOCK_OS?.trim()

    if (mocked === 'macos' || mocked === 'darwin') {
      return 'darwin'
    }

    if (mocked === 'windows' || mocked === 'win32') {
      return 'win32'
    }

    if (mocked === 'linux') {
      return 'linux'
    }
  }

  return process.platform
}
