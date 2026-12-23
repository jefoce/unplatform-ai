import { z } from 'zod'

import type { Dict } from '../utility-types'

const HubLfsSchema = z.object({ sha256: z.string() })

const HubFileSchema = z.object({
  rfilename: z.string(),
  size: z.number().int().min(0).nullish(),
  lfs: HubLfsSchema.nullish(),
})

const HubCardSchema = z.object({
  license: z.union([z.string(), z.array(z.string())]).nullish(),
  license_name: z.string().nullish(),
  license_link: z.string().nullish(),
  extra_gated_prompt: z.string().nullish().catch(null),
  extra_gated_description: z.string().nullish().catch(null),
  extra_gated_fields: z.unknown().optional(),
})

/** `GET /api/models/<repo>/revision/<rev>?blobs=true`, only the fields the check reads. */
export const HubModelSchema = z.object({
  id: z.string(),
  sha: z.string().regex(/^[0-9a-f]{40}$/),
  library_name: z.string().nullish(),
  pipeline_tag: z.string().nullish(),
  tags: z.array(z.string()).default([]),
  gated: z.union([z.boolean(), z.string()]).default(false),
  cardData: HubCardSchema.nullish().catch(null),
  siblings: z.array(HubFileSchema).default([]),
})

export type HubModel = z.infer<typeof HubModelSchema>

const TensorInfoSchema = z.object({
  dtype: z.string(),
  shape: z.array(z.number().int().min(0)),
})

type TensorInfo = z.infer<typeof TensorInfoSchema>

const TensorEntrySchema = z.record(z.string(), z.unknown())

export interface WeightHeader {
  path: string
  metadata: Dict<string>
  tensors: Dict<TensorInfo>
}

export interface RepoFile {
  path: string
  bytes: number
  sha256: string | null
}

export interface RepoLicense {
  id: string | null
  name: string | null
  url: string | null
}

export interface RepoFacts {
  repoId: string
  revision: string
  libraryName: string | null
  pipelineTag: string | null
  tags: readonly string[]
  isGated: boolean
  license: RepoLicense
  files: readonly RepoFile[]
  config: Dict<unknown> | null
  headers: readonly WeightHeader[]
}

/** Parses the JSON part of a safetensors header. Tensor data is never read. */
export function parseWeightHeader(path: string, json: unknown): WeightHeader | null {
  const parsed = TensorEntrySchema.safeParse(json)

  if (!parsed.success) {
    return null
  }

  const metadata = z.record(z.string(), z.string()).safeParse(parsed.data.__metadata__)
  const tensors: Dict<TensorInfo> = {}

  for (const [name, value] of Object.entries(parsed.data)) {
    if (name === '__metadata__') {
      continue
    }

    const tensor = TensorInfoSchema.safeParse(value)

    if (!tensor.success) {
      return null
    }

    tensors[name] = tensor.data
  }

  return { path, metadata: metadata.data ?? {}, tensors }
}
