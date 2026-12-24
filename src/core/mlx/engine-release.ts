import { z } from 'zod'

import data from './engine-release.json'

const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/)

/**
 * The one engine this version of the app works with. The app and the worker inside the archive speak
 * the same messages, so a change of either needs a new engine version.
 * `scripts/mlx/pack-bundle.sh` writes the sizes and hashes.
 */
const EngineReleaseSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),

  /** GitHub release file. Null until it is published: then a local archive stands in for it. */
  archiveUrl: z.url().nullable(),
  archiveBytes: z.number().int().positive(),
  archiveSha256: Sha256Schema,

  /** Of the worker files in `scripts/mlx`. A test fails when they change and this does not. */
  workerSha256: Sha256Schema,
})

export type MlxEngineRelease = z.infer<typeof EngineReleaseSchema>

export const MLX_ENGINE_RELEASE: MlxEngineRelease = EngineReleaseSchema.parse(data)
