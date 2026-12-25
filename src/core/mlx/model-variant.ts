import { compact, isNil } from 'lodash-es'

import { MLX_ENDPOINT_ID } from '../endpoints'
import { customPresetPrefix } from '../presets/custom'
import type { UpaiSizeMap } from '../protocol/upai'
import type { LocalRun } from '../schemas/local-run'
import { runAddOnsOf } from './add-ons'
import type { MlxInstalledModel } from './installed-model'
import type { MlxModelKind } from './mlx-layouts'
import { modelPresetOf } from './model-options'
import { mergeSettings, type MlxRunSettings, NO_SETTINGS } from './run-settings'
import { ASPECTS_1K, sizeTableOf } from './sizes'
import { type MlxSize, type MlxUserPreset, sizeLabelOf } from './user-preset'

/** Id the engine knows, from a picker id. Null for a model that runs elsewhere. */
export function mlxModelIdOf(presetId: string): string | null {
  const prefix = customPresetPrefix(MLX_ENDPOINT_ID)

  if (!presetId.startsWith(prefix)) {
    return null
  }

  return presetId.slice(prefix.length)
}

interface SizedModel {
  base: string
  kind: MlxModelKind
  resolutions: readonly MlxSize[]
}

/** The model's own sizes, then the ones the user added. Memory never hides one. */
export function modelSizes(model: SizedModel): UpaiSizeMap {
  const own = modelPresetOf(model.base)

  if (isNil(own)) {
    return {}
  }

  const table = sizeTableOf(own)
  const [firstTier = {}] = Object.values(own.video?.sizes ?? {})
  const isImage = isNil(own.video)
  const shapes = isImage ? ASPECTS_1K : firstTier
  const aspects = Object.keys(shapes)

  for (const size of model.resolutions) {
    const text = `${size.width}x${size.height}`

    // An exact size has one shape, so it stands for every aspect the menu can hold.
    table[sizeLabelOf(size)] = Object.fromEntries(
      aspects.map((aspect) => {
        return [aspect, text]
      }),
    )
  }

  return table
}

interface ModelSizeParams {
  model: MlxInstalledModel
  resolution: string
  aspectRatio: string
}

/** Null for a pair the model does not offer. */
export function modelSize(params: ModelSizeParams): MlxSize | null {
  const { model, resolution, aspectRatio } = params
  const text = modelSizes(model)[resolution]?.[aspectRatio]

  if (isNil(text)) {
    return null
  }

  const [width = 0, height = 0] = text.split('x').map(Number)

  return { width, height }
}

interface MlxActiveLora {
  model: MlxInstalledModel
  scale: number
}

export interface MlxRunChoice {
  preset: MlxUserPreset | null
  loras: readonly MlxActiveLora[]

  /** Add-ons that are on in the model's settings and that this run needs. */
  addOns: readonly MlxInstalledModel[]
}

function isPlainLora(model: MlxInstalledModel): boolean {
  return !isNil(model.lora) && isNil(model.lora.role)
}

interface RunChoiceParams {
  run: LocalRun
  installed: readonly MlxInstalledModel[]
  hasReferences: boolean
}

/** The preset and LoRAs one run names, from what is installed. Unknown ones are an error. */
export function runChoiceOf(model: MlxInstalledModel, params: RunChoiceParams): MlxRunChoice {
  const { run, installed, hasReferences } = params
  let preset: MlxUserPreset | null = null

  if (!isNil(run.preset)) {
    preset =
      model.presets.find((item) => {
        return item.id === run.preset
      }) ?? null

    if (isNil(preset)) {
      throw new Error('The preset no longer exists')
    }
  }

  const used = run.loras.filter((item) => {
    return item.strength > 0
  })

  const loras = used.map((item) => {
    const found = installed.find((other) => {
      // An add-on with a role runs through the model's settings, never as a plain LoRA.
      return other.id === item.id && isPlainLora(other) && !isNil(other.installedAt)
    })

    if (isNil(found?.lora)) {
      throw new Error('A LoRA of this run is not installed')
    }

    return { model: found, scale: (found.lora.scale * item.strength) / 100 }
  })

  const ready = installed.filter((item) => {
    return !isNil(item.installedAt)
  })

  const addOns = runAddOnsOf({ model, installed: ready }, hasReferences)

  return { preset, loras: withoutOtherSpeed(loras, addOns), addOns }
}

/** Two speed LoRAs spoil a clip. The one made for references wins over the one made without. */
function withoutOtherSpeed(
  loras: readonly MlxActiveLora[],
  addOns: readonly MlxInstalledModel[],
): readonly MlxActiveLora[] {
  const hasSpeed = addOns.some((addOn) => {
    return addOn.lora?.role === 'reference-speed'
  })

  if (!hasSpeed) {
    return loras
  }

  return loras.filter((lora) => {
    return isNil(lora.model.lora?.steps)
  })
}

/** Noise levels of the speed LoRA that set the number of steps. Null when the user changed it. */
export function runSigmasOf(choice: MlxRunChoice, steps: number | null): readonly number[] | null {
  const models = [
    ...choice.addOns,
    ...choice.loras.map((lora) => {
      return lora.model
    }),
  ]

  const speed = models.find((model) => {
    return model.lora?.sigmas?.length === (steps ?? 0) + 1
  })

  return speed?.lora?.sigmas ?? null
}

/** The preset wins, then what a LoRA needs, then the model's settings, then its standard ones. */
export function runSettingsOf(model: MlxInstalledModel, choice: MlxRunChoice): MlxRunSettings {
  const own = modelPresetOf(model.base)

  const parts = [
    ...choice.addOns.map((addOn) => {
      return addOn.lora
    }),
    ...choice.loras.map((lora) => {
      return lora.model.lora
    }),
  ]

  const needs = compact(parts).map((lora) => {
    const { steps, guidance, scheduler } = lora

    return { ...NO_SETTINGS, steps, guidance, scheduler }
  })

  const standard: MlxRunSettings = {
    ...NO_SETTINGS,
    steps: own?.steps ?? null,
    guidance: own?.guidance ?? null,
  }

  return mergeSettings([...compact([choice.preset]), ...needs, model.settings, standard])
}
