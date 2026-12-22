import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isFunction, isNil, isString } from 'lodash-es'
import { z } from 'zod'

import { SECRET_NAMES, SECRET_SCHEMAS, type SecretName } from '@/core/secret-names'

import { readJson, writeJsonAtomic } from '../fs/json-file'
import { STORAGE_ROOT } from '../paths'
import { assertWindowsFileAcl, grantWindowsFileAcl } from './file-acl'
import type { SecretBackend } from './types'

const FILE = path.join(STORAGE_ROOT, 'secrets.json')
const SecretsFileSchema = z.record(z.string(), z.unknown())

type Values = Partial<Record<SecretName, string>>

/**
 * Local file secret backend: 0600 on POSIX, current-user ACL on Windows.
 */
export function fileBackend(): SecretBackend {
  return {
    kind: 'file' as const,
    probe: async () => {
      return { state: 'has-access', names: [] }
    },
    getAll: readAll,
    get: async (name: SecretName): Promise<string | null> => {
      return (await readAll())[name] ?? null
    },
    set: async (name: SecretName, value: string): Promise<void> => {
      const values = await readAll()

      values[name] = value
      await writeAll(values)
    },
    remove: async (name: SecretName): Promise<void> => {
      const values = await readAll()

      if (isNil(values[name])) {
        return
      }

      delete values[name]
      await writeAll(values)
    },
  }
}

function assertPosixPermissions(mode: number, uid: number): void {
  if ((mode & 0o077) !== 0) {
    throw new Error('Secrets file permissions are too open')
  }

  let currentUid: number | null = null

  if (isFunction(process.getuid)) {
    currentUid = process.getuid()
  }

  if (!isNil(currentUid) && uid !== currentUid) {
    throw new Error('Secrets file is owned by another user')
  }
}

/**
 * Missing files read as empty. Broadened permissions throw.
 */
async function readAll(): Promise<Values> {
  const stats = await fs.stat(FILE).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }

    throw error
  })

  if (!stats) {
    return {}
  }

  if (process.platform === 'win32') {
    await assertWindowsFileAcl(FILE)
  } else {
    assertPosixPermissions(stats.mode, stats.uid)
  }

  const raw = await readJson(FILE, SecretsFileSchema)

  if (!raw) {
    return {}
  }

  const values: Values = {}

  for (const name of SECRET_NAMES) {
    const value = raw[name]

    if (!isString(value)) {
      continue
    }

    const parsed = SECRET_SCHEMAS[name].safeParse(value)

    if (parsed.success) {
      values[name] = parsed.data
    }
  }

  return values
}

export async function clearSecretsFile(): Promise<void> {
  await writeAll({})
}

async function writeAll(values: Values): Promise<void> {
  await writeJsonAtomic({ file: FILE, data: values, opts: { mode: 0o600 } })

  if (process.platform === 'win32') {
    await grantWindowsFileAcl(FILE)
  }
}
