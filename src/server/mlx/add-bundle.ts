import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { bundleOf, bundlePartsOf, bundleSettingsOf } from '@/core/mlx/bundles'
import { linkOfLora } from '@/core/mlx/lora-recipes'

import { HttpError } from '../errors'
import { addLoraFile, assertLicense } from './add-model'
import { listInstalledModels, patchInstalledModel, requireInstalledModel } from './installed-models'
import { startModelDownload } from './model-download'
import { handleInstalled, syncEndpoint } from './picker-sync'

/** Downloads what is missing of a bundle and turns it on. It takes effect once all parts are there. */
export async function addMlxBundle(modelId: string, hasAcceptedLicense: boolean): Promise<void> {
  const model = await requireInstalledModel(modelId)
  const bundle = bundleOf(model.base)

  if (isNil(bundle) || !isNil(model.lora)) {
    throw new HttpError(400, 'This model has no tested setup')
  }

  const parts = bundlePartsOf(bundle, await listInstalledModels())

  const missing = parts.filter((part) => {
    return isNil(part.added)
  })

  if (!isEmpty(missing)) {
    assertLicense(hasAcceptedLicense)
  }

  // One after another: a failure leaves the parts before it, and the button adds the rest.
  for (const { pinned } of missing) {
    const { path, revision, title } = pinned

    await addLoraFile(modelId, {
      link: linkOfLora(pinned),
      path,
      revision,
      name: title,
      hasAcceptedLicense,
    })
  }

  for (const { added } of parts) {
    if (!isNil(added)) {
      // Does nothing for a finished one, and goes on with a paused one.
      startModelDownload(added, handleInstalled)
    }
  }

  await patchInstalledModel(modelId, { settings: bundleSettingsOf(model.settings) })
  await syncEndpoint()
}
