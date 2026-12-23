import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let root = ''

async function loadFileBackend() {
  vi.resetModules()
  const { fileBackend } = await import('@/server/secrets/file')

  return fileBackend()
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-secrets-file-'))
  vi.stubEnv('STORAGE_ROOT', root)
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

describe('secrets file backend', () => {
  // Windows has no POSIX modes, the file backend is Linux-only (keychain/Credential Manager elsewhere).
  describe.skipIf(process.platform === 'win32')('POSIX modes', () => {
    it('writes the file with mode 0600 and reads it back', async () => {
      const backend = await loadFileBackend()

      await backend.set('R2_BUCKET', 'bucket')

      const stats = await fs.stat(path.join(root, 'secrets.json'))

      expect(stats.mode & 0o777).toBe(0o600)
      expect(await backend.get('R2_BUCKET')).toBe('bucket')
    })

    it('rejects a file readable by group or others and leaves it untouched', async () => {
      const file = path.join(root, 'secrets.json')

      await fs.writeFile(file, JSON.stringify({ R2_BUCKET: 'bucket' }))
      await fs.chmod(file, 0o644)
      const backend = await loadFileBackend()

      await expect(backend.get('R2_BUCKET')).rejects.toThrow(/permissions/i)
      await expect(backend.getAll()).rejects.toThrow(/permissions/i)
      await expect(backend.set('R2_BUCKET', 'other')).rejects.toThrow(/permissions/i)

      const raw = JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>

      expect(raw).toEqual({ R2_BUCKET: 'bucket' })
    })
  })

  it('builds a current-user-only icacls grant command', async () => {
    const { buildIcaclsGrantArgs, buildIcaclsReadArgs } = await import('@/server/secrets/file-acl')

    expect(buildIcaclsGrantArgs('alice', 'C:/Users/alice/secrets.json')).toEqual([
      'C:/Users/alice/secrets.json',
      '/inheritance:r',
      '/grant:r',
      'alice:F',
    ])

    expect(buildIcaclsReadArgs('C:/Users/alice/secrets.json')).toEqual([
      'C:/Users/alice/secrets.json',
    ])
  })

  it('parses icacls output and rejects broadened principals', async () => {
    const { isCurrentUserOnlyAcl, parseIcaclsPrincipals } =
      await import('@/server/secrets/file-acl')

    const allowed = [
      'C:\\Users\\alice\\secrets.json HOST\\alice:(F)',
      'C:\\Users\\alice\\secrets.json NT AUTHORITY\\SYSTEM:(F)',
      'C:\\Users\\alice\\secrets.json BUILTIN\\Administrators:(F)',
    ].join('\r\n')

    expect(parseIcaclsPrincipals(allowed)).toEqual([
      'HOST\\alice',
      'NT AUTHORITY\\SYSTEM',
      'BUILTIN\\Administrators',
    ])

    expect(isCurrentUserOnlyAcl(allowed, 'alice')).toBe(true)

    expect(isCurrentUserOnlyAcl('C:\\Users\\alice\\secrets.json HOST\\alice:(F)', 'alice')).toBe(
      true,
    )

    expect(
      isCurrentUserOnlyAcl(`${allowed}\r\nC:\\Users\\alice\\secrets.json Everyone:(F)`, 'alice'),
    ).toBe(false)

    expect(isCurrentUserOnlyAcl('C:\\Users\\alice\\secrets.json BUILTIN\\Users:(F)', 'alice')).toBe(
      false,
    )

    expect(isCurrentUserOnlyAcl('C:\\Users\\alice\\secrets.json HOST\\bob:(F)', 'alice')).toBe(
      false,
    )

    expect(isCurrentUserOnlyAcl('C:\\Users\\alice\\secrets.json', 'alice')).toBe(false)
  })
})
