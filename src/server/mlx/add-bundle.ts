import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { MlxAddBody } from '@/core/api/mlx'
import { messageOf } from '@/core/errors'
import { bundleOf, bundlePartsOf, bundleSettingsOf } from '@/core/mlx/bundles'
import { linkOfLora } from '@/core/mlx/lora-recipes'

import { HttpError } from '../errors'
import { addLoraFile, addMlxModel, assertLicense } from './add-model'
import { listInstalledModels, patchInstalledModel, requireInstalledModel } from './installed-models'
import { startModelDownload } from './model-download'
import { handleInstalled, syncEndpoint } from './picker-sync'

/** Some models have a flaw that a small add-on repairs. The window names it beside the model. */
export async function addMlxModelWithFix(body: MlxAddBody): Promise<void> {
  const id = await addMlxModel(body)
  const { base } = await requireInstalledModel(id)

  if (bundleOf(base)?.isIncluded !== true) {
    return
  }

  try {
    await addMlxBundle(id, body.hasAcceptedLicense)
  } catch (error) {
    // The model is on its way, and its row offers the fix again.
    console.error('[mlx] the fix of a model was not added', messageOf(error, 'unknown'))
  }
}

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

  await patchInstalledModel(modelId, { settings: bundleSettingsOf(model.settings, bundle) })
  await syncEndpoint()
}
