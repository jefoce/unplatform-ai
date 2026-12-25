import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { MlxLoraCheck, MlxLoraCheckBody } from '@/core/api/mlx'
import { type MlxBundle, onlyInBundle } from '@/core/mlx/bundles'
import { parseCivitaiLink } from '@/core/mlx/civitai'
import { popularLoraOf } from '@/core/mlx/lora-recipes'
import { parseRepoLink, type RepoLink } from '@/core/mlx/repo-link'

import { HttpError } from '../errors'
import { checkCivitaiLora } from './check-civitai-lora'
import { fetchHubModel } from './hub'

/** A LoRA is small next to a model. A larger file is a whole model, except for one the app knows. */
const LORA_MAX_BYTES = 4e9

/** LoRA files of a link the user pasted. A part that works only in a bundle is not offered alone. */
export async function checkMlxLora(body: MlxLoraCheckBody): Promise<MlxLoraCheck> {
  const check = await readLoraPage(body)
  const { repoId } = check
  let bundle: MlxBundle | null = null

  const files = check.files.filter((file) => {
    const found = onlyInBundle({ base: body.base, repoId, label: file.label })

    bundle ??= found

    return isNil(found)
  })

  if (isEmpty(files) && !isNil(bundle)) {
    throw new HttpError(400, bundleText(bundle))
  }

  return { ...check, files }
}

export function bundleText(bundle: MlxBundle): string {
  return `This LoRA works only as part of "${bundle.title}". Use that button under the model.`
}

/** Whether a file fits the model shows only when it loads. */
export async function readLoraPage(body: MlxLoraCheckBody): Promise<MlxLoraCheck> {
  const civitai = parseCivitaiLink(body.link)

  if (!isNil(civitai)) {
    return checkCivitaiLora(civitai, body.base)
  }

  const hub = parseRepoLink(body.link)

  if (isNil(hub)) {
    throw new HttpError(
      400,
      'Paste a Civitai or Hugging Face link, like civitai.com/models/123 or huggingface.co/owner/lora',
    )
  }

  return checkHubLora(hub)
}

async function checkHubLora(link: RepoLink): Promise<MlxLoraCheck> {
  const model = await fetchHubModel(link)

  if (isNil(model)) {
    throw new HttpError(404, 'The repo does not exist, or it is private.')
  }

  const files = model.siblings
    .filter((file) => {
      const isKnown = !isNil(popularLoraOf(model.id, file.rfilename))
      const isSmall = (file.size ?? 0) < LORA_MAX_BYTES

      return file.rfilename.endsWith('.safetensors') && (isSmall || isKnown)
    })
    .map((file) => {
      return {
        path: file.rfilename,
        label: file.rfilename,
        bytes: file.size ?? 0,
        sha256: file.lfs?.sha256 ?? null,
        revision: model.sha,
        trigger: null,
      }
    })

  if (isEmpty(files)) {
    throw new HttpError(400, 'The repo has no LoRA in safetensors format.')
  }

  const [license] = [model.cardData?.license ?? null].flat()

  return {
    repoId: model.id,
    license: {
      id: license ?? null,
      name: model.cardData?.license_name ?? null,
      url: `https://huggingface.co/${model.id}`,
    },
    files,
    isGated: model.gated !== false,
    warning: null,
  }
}
