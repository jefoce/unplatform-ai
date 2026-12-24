import { z } from 'zod'

import data from './engine-release.json'

const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/)

/**
 * The one engine this version of the app works with, from the release of
 * https://github.com/jefoce/unplatform-ai-mlx. The file next to this one is a copy of
 * `engine-release.json` there. App and engine speak the same messages, so they change together.
 */
const EngineReleaseSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),

  /** GitHub release file. Null until it is published: then a local archive stands in for it. */
  archiveUrl: z.url().nullable(),
  archiveBytes: z.number().int().positive(),
  archiveSha256: Sha256Schema,

  /** Original image models it can run, in lower case. The app offers exactly these. */
  imageModels: z.array(z.string()).min(1).readonly(),
})

export type MlxEngineRelease = z.infer<typeof EngineReleaseSchema>

export const MLX_ENGINE_RELEASE: MlxEngineRelease = EngineReleaseSchema.parse(data)
