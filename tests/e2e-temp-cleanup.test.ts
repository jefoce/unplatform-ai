import { access, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { removeTempDir } from './e2e/lib/cdp.mjs'

function codeError(code: string): Error {
  return Object.assign(new Error(code), { code })
}

function rejectEnonempty(): Promise<never> {
  return Promise.reject(codeError('ENOTEMPTY'))
}

function rejectAccess(): Promise<never> {
  return Promise.reject(codeError('EACCES'))
}

describe('e2e temp cleanup', () => {
  it('ignores a leftover ENOTEMPTY after the retries', async () => {
    await expect(removeTempDir('/tmp/upai', rejectEnonempty)).resolves.toBeUndefined()
  })

  it('rethrows another cleanup error', async () => {
    await expect(removeTempDir('/tmp/upai', rejectAccess)).rejects.toThrow('EACCES')
  })

  it('removes a real tree', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'upai-e2e-rm-'))

    await mkdir(path.join(dir, 'nested'))
    await writeFile(path.join(dir, 'nested', 'file'), 'x')
    await removeTempDir(dir)

    await expect(access(dir)).rejects.toThrow()
  })
})
