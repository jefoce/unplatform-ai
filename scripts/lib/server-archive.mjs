import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { constants as z, zstdCompressSync, zstdDecompressSync } from 'node:zlib'

import { tarInvocation } from './tar-command.mjs'

const ZSTD_MAGIC = 0xfd2fb528

/**
 * Resolves the exit code of a spawned process.
 */
function exitCode(child) {
  return new Promise((resolve, reject) => {
    child.once('close', resolve)
    child.once('error', reject)
  })
}

/**
 * Level 19 zstd with up to 8 workers.
 * Falls back to one thread when the build has no multithreading.
 */
function zstdCompress(data) {
  const params = {
    [z.ZSTD_c_compressionLevel]: 19,
    [z.ZSTD_c_nbWorkers]: Math.min(os.availableParallelism(), 8),
    [z.ZSTD_c_checksumFlag]: 1,
  }

  try {
    return zstdCompressSync(data, { params })
  } catch {
    console.warn('[server-archive] zstd built without multithreading, packing on one thread')

    return zstdCompressSync(data, { params: { ...params, [z.ZSTD_c_nbWorkers]: 0 } })
  }
}

/**
 * Packs `dir` as a zstd tar archive through a temp file.
 * Buffers the tar until Node fixes multithreaded zstd streams.
 */
export async function packArchive(dir, archive) {
  const temp = `${archive}.tmp`
  const invocation = tarInvocation({ args: ['-cf', '-', '-C', dir, '.'] })
  const tar = spawn(invocation.command, invocation.args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    // macOS tar otherwise writes an AppleDouble `._` file for every entry.
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  })
  const chunks = []
  let stderr = ''
  tar.stderr.on('data', (chunk) => {
    stderr += chunk
  })
  const tarDone = exitCode(tar)

  try {
    for await (const chunk of tar.stdout) {
      chunks.push(chunk)
    }
    const tarCode = await tarDone
    if (tarCode !== 0) {
      throw new Error(`tar exited with ${String(tarCode)} while packing ${dir}: ${stderr.trim()}`)
    }
    await fs.writeFile(temp, zstdCompress(Buffer.concat(chunks)))
    await fs.rename(temp, archive)
  } catch (error) {
    await tarDone.catch(() => {})
    await fs.rm(temp, { force: true })
    throw error
  }

  const { size } = await fs.stat(archive)

  return size
}

/**
 * Unpacks a zstd tar through tar stdin.
 * Tar needs no zstd support this way.
 */
export async function unpackArchive(archive, dir) {
  const data = await fs.readFile(archive)
  if (data.length < 4 || data.readUInt32LE(0) !== ZSTD_MAGIC) {
    throw new Error(`${path.basename(archive)} is not a zstd archive`)
  }

  const invocation = tarInvocation({ args: ['-xf', '-', '-C', dir] })
  const tar = spawn(invocation.command, invocation.args, { stdio: ['pipe', 'pipe', 'pipe'] })
  let stderr = ''
  tar.stderr.on('data', (chunk) => {
    stderr += chunk
  })
  const tarDone = exitCode(tar)

  try {
    tar.stdin.end(zstdDecompressSync(data))
  } catch (error) {
    tar.stdin.destroy()
    await tarDone.catch(() => {})
    throw error
  }

  const tarCode = await tarDone
  if (tarCode !== 0) {
    throw new Error(
      `tar exited with ${String(tarCode)} while unpacking ${archive}: ${stderr.trim()}`,
    )
  }
}

/**
 * Extracts `archive` to a temp dir, runs `run`, then removes the dir.
 */
export async function withExtractedArchive(params) {
  const { archive, run } = params
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'unplatform-ai-archive-'))

  try {
    await unpackArchive(archive, dir)

    return await run(dir)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
