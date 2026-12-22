import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { MlxLoraCheck } from '@/core/api/mlx'
import type { RepoLink } from '@/core/mlx/repo-link'

import { HttpError } from '../errors'
import { fetchHubModel } from './hub'

/** A LoRA is small next to a model. A larger file is a whole model. */
const LORA_MAX_BYTES = 4e9

/** LoRA files of one repo. Whether one fits the model shows only when it loads. */
export async function checkMlxLora(link: RepoLink): Promise<MlxLoraCheck> {
  const model = await fetchHubModel(link)

  if (isNil(model)) {
    throw new HttpError(404, 'The repo does not exist, or it is private.')
  }

  const files = model.siblings
    .filter((file) => {
      return file.rfilename.endsWith('.safetensors') && (file.size ?? 0) < LORA_MAX_BYTES
    })
    .map((file) => {
      return { path: file.rfilename, bytes: file.size ?? 0, sha256: file.lfs?.sha256 ?? null }
    })

  if (isEmpty(files)) {
    throw new HttpError(400, 'The repo has no LoRA in safetensors format.')
  }

  const [license] = [model.cardData?.license ?? null].flat()

  return {
    repoId: model.id,
    revision: model.sha,
    license: {
      id: license ?? null,
      name: model.cardData?.license_name ?? null,
      url: `https://huggingface.co/${model.id}`,
    },
    files,
  }
}
