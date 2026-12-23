import 'server-only'

import { compact, isEmpty, isNil, partition } from 'lodash-es'

import type { MlxLoraCheck, MlxLoraFile } from '@/core/api/mlx'
import {
  type CivitaiLink,
  type CivitaiModel,
  civitaiPageUrl,
  civitaiRepoId,
  type CivitaiVersion,
  fitsCivitaiBase,
} from '@/core/mlx/civitai'

import { HttpError } from '../errors'
import { fetchCivitaiModel } from './civitai'

const LORA_TYPES = new Set(['LORA', 'LoCon'])
const TRIGGER_MAX = 300

/**
 * LoRA files of one Civitai page. A page often holds versions for many models, so the ones
 * for this model come first, and the others only when the link names one or none fits.
 */
export async function checkCivitaiLora(link: CivitaiLink, base: string): Promise<MlxLoraCheck> {
  const model = await fetchCivitaiModel(link.modelId)

  if (isNil(model)) {
    throw new HttpError(404, 'Civitai has no such model, or it is private.')
  }

  if (!LORA_TYPES.has(model.type)) {
    throw new HttpError(400, `This Civitai page is a ${model.type}, not a LoRA.`)
  }

  const versions = versionsFor({ model, link, base })
  const files = versions.flatMap(filesOf)
  const [first] = versions
  const [file] = files

  if (isNil(first) || isNil(file)) {
    throw new HttpError(400, 'The page has no LoRA the app can download in safetensors format.')
  }

  const repoId = civitaiRepoId(link.modelId)

  return {
    repoId,
    license: {
      id: null,
      name: licenseNameOf(model),
      url: civitaiPageUrl(repoId, file.revision),
    },
    files,
    isGated: false,
    warning: warningOf(first, base),
  }
}

interface VersionsParams {
  model: CivitaiModel
  link: CivitaiLink
  base: string
}

function versionsFor(params: VersionsParams): CivitaiVersion[] {
  const { model, link, base } = params

  const usable = model.modelVersions.filter((version) => {
    return !isEmpty(filesOf(version))
  })

  const [named, others] = partition(usable, (version) => {
    return String(version.id) === link.versionId
  })

  if (!isNil(link.versionId) && isEmpty(named)) {
    throw new HttpError(400, 'This version is not there, or it runs only on the Civitai site.')
  }

  const fitting = others.filter((version) => {
    return fitsCivitaiBase(version.baseModel, base)
  })

  const wanted = [...named, ...fitting]

  if (isEmpty(wanted)) {
    return usable.slice(0, 1)
  }

  return wanted
}

function filesOf(version: CivitaiVersion): MlxLoraFile[] {
  if (version.usageControl === 'Generation') {
    return []
  }

  return compact(
    version.files?.map((file) => {
      const sha256 = file.hashes?.SHA256?.toLowerCase()

      // Without a hash there is no way to tell that the download is the file on the page.
      if (!file.name.endsWith('.safetensors') || isNil(sha256)) {
        return null
      }

      const name = file.name.replaceAll(/[/\\]/g, '_')

      return {
        path: `${file.id}/${name}`,
        label: `${version.name}: ${file.name}`,
        bytes: Math.round(file.sizeKB * 1024),
        sha256,
        revision: String(version.id),
        trigger: triggerOf(version),
      }
    }),
  )
}

function triggerOf(version: CivitaiVersion): string | null {
  const words = compact(
    version.trainedWords?.map((word) => {
      return word.trim().replace(/,$/, '')
    }),
  )

  if (isEmpty(words)) {
    return null
  }

  return words.join(', ').slice(0, TRIGGER_MAX)
}

function licenseNameOf(model: CivitaiModel): string {
  if (isEmpty(model.allowCommercialUse) || model.allowCommercialUse === 'None') {
    return 'Terms on Civitai, no commercial use'
  }

  return 'Terms on Civitai'
}

function warningOf(version: CivitaiVersion, base: string): string | null {
  if (fitsCivitaiBase(version.baseModel, base)) {
    return null
  }

  return `Civitai lists this LoRA for ${version.baseModel ?? 'another model'}. It may do nothing here, or fail.`
}
