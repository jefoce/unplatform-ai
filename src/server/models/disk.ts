import 'server-only'

import fs from 'node:fs/promises'

import type { BuiltinModel } from '@/core/models/model-schema'

import { ModelError } from './errors'
import { totalModelBytes } from './store'

const FREE_SPACE_FACTOR = 2.5

export async function freeBytesOnDisk(dir: string): Promise<number> {
  const stats = await fs.statfs(dir)

  return stats.bavail * stats.bsize
}

interface AssertFreeSpaceParams {
  model: BuiltinModel
  dir: string
  freeBytes: (dir: string) => Promise<number>
}

export async function assertFreeSpace(params: AssertFreeSpaceParams): Promise<void> {
  const { model, dir, freeBytes } = params
  const total = totalModelBytes(model)
  const required = total * FREE_SPACE_FACTOR
  const free = await freeBytes(dir)

  if (free < required) {
    throw new ModelError(
      'no-space',
      `Not enough disk space: ${free} bytes free, ${required} bytes needed`,
    )
  }
}
