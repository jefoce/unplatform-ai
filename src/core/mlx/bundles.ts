import { isNil, omit } from 'lodash-es'

import type { MlxInstalledModel } from './installed-model'
import { popularLorasOf } from './lora-recipes'
import type { LoraRole } from './lora-roles'
import type { PopularLora } from './popular-loras'
import type { MlxRunSettings } from './run-settings'

interface PairedPart {
  role: LoraRole

  /** Any version of the part, by its file or page name. */
  name: RegExp
}

/** Add-ons that were tested together. One button downloads what is missing and turns all of them on. */
export interface MlxBundle {
  title: string

  /** Original model, in lower case. */
  base: string
  text: string
  note: string
  roles: readonly LoraRole[]

  /** Set when a part makes results worse on its own, so it comes only with the bundle. */
  paired: PairedPart | null

  /** Downloads with the model itself, because it repairs a flaw of that model. */
  isIncluded: boolean
}

/** Both draw a fine grid on skin and fabric. Measured, and known to their communities. */
const GRID_BASES = [
  'qwen/qwen-image-2.1',
  'qwen/qwen-image-2.1-turbo',
  'krea/krea-2-turbo',
  'krea/krea-2-raw',
]

function gridFixOf(base: string): MlxBundle {
  return {
    base,
    title: 'Remove the fine grid',
    text: 'This model leaves a fine grid on skin, hair and fabric. Another picture decoder removes it, in the same time and memory.',
    note: 'Used for every new image. Turn it off in the settings of the model.',
    roles: ['decoder'],
    paired: null,
    isIncluded: true,
  }
}

const BUNDLES: readonly MlxBundle[] = [
  ...GRID_BASES.map(gridFixOf),
  {
    base: 'minimaxai/minimax-h3',
    title: 'Best tested setup for references',
    text: 'Makes clips from your own pictures, videos and sounds. At 480p it draws small first, then at full size with a motion fix. Faces and objects came out cleaner in our test.',
    roles: ['reference-model', 'reference-speed', 'reference-motion'],
    note: 'New clips start at 480p while this is on. Turn it off in the settings of the model.',
    paired: { role: 'reference-motion', name: /singularity/i },
    isIncluded: false,
  },
]

export function bundleOf(base: string): MlxBundle | null {
  return (
    BUNDLES.find((bundle) => {
      return bundle.base === base.toLowerCase()
    }) ?? null
  )
}

/** Pinned LoRAs the user adds one by one. */
export function singleLorasOf(base: string): PopularLora[] {
  const paired = bundleOf(base)?.paired

  return popularLorasOf(base).filter((lora) => {
    return isNil(paired) || lora.role !== paired.role
  })
}

interface LoraSourceNames {
  base: string
  repoId: string
  label: string
}

/** The bundle a LoRA belongs to, when it must not be added alone. */
export function onlyInBundle(source: LoraSourceNames): MlxBundle | null {
  const bundle = bundleOf(source.base)
  const isPaired = bundle?.paired?.name.test(`${source.repoId} ${source.label}`) === true

  if (!isPaired) {
    return null
  }

  return bundle
}

type BundleLora = Pick<MlxInstalledModel, 'id' | 'base' | 'lora'>

export interface MlxBundlePart<T> {
  pinned: PopularLora

  /** The add-on with this job, downloaded or on its way. */
  added: T | null
}

/** Every part of a bundle, next to what the user already has of it. */
export function bundlePartsOf<T extends BundleLora>(
  bundle: MlxBundle,
  loras: readonly T[],
): MlxBundlePart<T>[] {
  return popularLorasOf(bundle.base)
    .filter((pinned) => {
      return !isNil(pinned.role) && bundle.roles.includes(pinned.role)
    })
    .map((pinned) => {
      const added = loras.find((item) => {
        return item.lora?.base.toLowerCase() === bundle.base && item.lora.role === pinned.role
      })

      return { pinned, added: added ?? null }
    })
}

/** Turns the bundle on. An add-on that was off or replaced goes back to its default. */
export function bundleSettingsOf(settings: MlxRunSettings, bundle: MlxBundle): MlxRunSettings {
  const addOns = omit(settings.addOns, bundle.roles)

  if (isNil(bundle.paired)) {
    return { ...settings, addOns }
  }

  return { ...settings, isTwoSize: true, addOns }
}

/** Whether the user still has to say yes or no to a bundle whose parts are all there. */
export function isBundleOpen(settings: MlxRunSettings, bundle: MlxBundle): boolean {
  return !isNil(bundle.paired) && isNil(settings.isTwoSize)
}
