import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import type { EnginePack } from '@/core/engines/engine-pack'

import { removeTreeIn } from '../fs/remove-tree'
import { ENGINES_DIR } from '../paths'
import { hashFile } from '../storage/hash'
import { extractEnginePackArchive } from './archive'
import { EnginePackError } from './errors'
import { commitPackDir, packDir, sizeOf, writePackMarker } from './packs'

interface InstallEnginePackParams {
  pack: EnginePack
  archivePath: string
  signal?: AbortSignal
}

/**
 * Verifies the archive, extracts the provider files and moves the marked
 * folder into place atomically. The archive is deleted only on success.
 */
export async function installEnginePack(params: InstallEnginePackParams): Promise<void> {
  const { pack, archivePath } = params

  throwIfCancelled(params.signal)
  await verifyArchive({ pack, archivePath })

  const target = packDir(pack)
  const tempDir = path.join(path.dirname(target), `.${pack.version}.tmp-${randomUUID()}`)

  try {
    await extractEnginePackArchive({ archivePath, destDir: tempDir, files: pack.files })
    await writePackMarker({ pack, dir: tempDir })
    throwIfCancelled(params.signal)
    await commitPackDir({ pack, tempDir })
  } catch (error) {
    await removeTreeIn({ root: ENGINES_DIR, dir: tempDir }).catch(() => {})

    throw error
  }

  await fs.unlink(archivePath).catch(() => {})
}

interface VerifyArchiveParams {
  pack: EnginePack
  archivePath: string
}

async function verifyArchive(params: VerifyArchiveParams): Promise<void> {
  const { pack, archivePath } = params
  const size = await sizeOf(archivePath)

  if (size !== pack.archiveBytes) {
    throw new EnginePackError(
      'network',
      `Incomplete engine pack download for ${pack.id} (${size ?? 0} of ${pack.archiveBytes} bytes)`,
    )
  }

  const digest = await hashFile(archivePath)

  if (digest.sha256Hex !== pack.archiveSha256) {
    await fs.unlink(archivePath).catch(() => {})

    throw new EnginePackError('checksum', `Checksum mismatch for ${pack.id}`)
  }
}

function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw new Error('Download cancelled')
  }
}
