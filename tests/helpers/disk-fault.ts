import type fs from 'node:fs/promises'

interface DiskFault {
  file: string
  skip: number
  left: number
}

const fault: DiskFault = { file: '', skip: 0, left: 0 }

function isFailing(file: unknown): boolean {
  if (fault.file === '' || !String(file).endsWith(fault.file)) {
    return false
  }

  if (fault.skip > 0) {
    fault.skip -= 1

    return false
  }

  if (fault.left <= 0) {
    return false
  }

  fault.left -= 1

  return true
}

/**
 * `file` is the end of the path whose reads fail. `skip` reads still work first, then
 * `count` of them fail.
 */
interface FailReadsParams {
  file: string
  skip?: number
  count?: number
}

/** Fails reads of one file like a disk error while `run` runs. */
export async function failReads<T>(params: FailReadsParams, run: () => Promise<T>): Promise<T> {
  const { file, skip = 0, count = Number.POSITIVE_INFINITY } = params

  fault.file = file
  fault.skip = skip
  fault.left = count

  try {
    return await run()
  } finally {
    fault.file = ''
  }
}

interface FsModule {
  default: typeof fs
}

/** `node:fs/promises` whose reads obey `failReads`. For `vi.mock`. */
export async function faultyFs(original: () => Promise<FsModule>): Promise<FsModule> {
  const actual = await original()
  const real = actual.default

  const readFile = async (...args: Parameters<typeof fs.readFile>) => {
    if (isFailing(args[0])) {
      throw Object.assign(new Error('EIO: i/o error, read'), { code: 'EIO' })
    }

    return real.readFile(...args)
  }

  const readdir = async (...args: Parameters<typeof fs.readdir>) => {
    if (isFailing(args[0])) {
      throw Object.assign(new Error('EIO: i/o error, scandir'), { code: 'EIO' })
    }

    return real.readdir(...args)
  }

  const patched = {
    ...real,
    readFile: readFile as typeof fs.readFile,
    readdir: readdir as unknown as typeof fs.readdir,
  }

  return { ...actual, default: patched }
}
