import fs from 'node:fs/promises'

import { vi } from 'vitest'

function diskError(code: string): Error {
  return Object.assign(new Error(code), { code })
}

/** The disk fails for one file. Everything else can be read. Undo it with `vi.restoreAllMocks`. */
export function breakReads(broken: string, code: string): void {
  const read = fs.readFile

  vi.spyOn(fs, 'readFile').mockImplementation(((file: string, ...rest: []) => {
    if (file === broken) {
      return Promise.reject(diskError(code))
    }

    return read(file, ...rest)
  }) as typeof fs.readFile)
}

/** One file can not even be looked at, as in a folder without rights. */
export function denyFile(denied: string, code: string): void {
  const { access, stat } = fs

  breakReads(denied, code)

  vi.spyOn(fs, 'access').mockImplementation((file, ...rest) => {
    if (file === denied) {
      return Promise.reject(diskError(code))
    }

    return access(file, ...rest)
  })

  vi.spyOn(fs, 'stat').mockImplementation(((file: string, ...rest: []) => {
    if (file === denied) {
      return Promise.reject(diskError(code))
    }

    return stat(file, ...rest)
  }) as typeof fs.stat)
}
