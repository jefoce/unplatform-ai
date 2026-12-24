import { isNil, omit } from 'lodash-es'

import type { MlxInstalledModel } from './installed-model'
import { popularLorasOf } from './lora-recipes'
import type { LoraRole } from './lora-roles'
import type { PopularLora } from './popular-loras'
import type { MlxRunSettings } from './run-settings'

/** Add-ons that were tested together. One button downloads what is missing and turns all of them on. */
export interface MlxBundle {
  title: string

  /** Original model, in lower case. */
  base: string
  text: string
  roles: readonly LoraRole[]

  /** The part that makes clips worse on its own, so it comes only with the bundle. */
  pairedRole: LoraRole

  /** Any version of that part, by its file or page name. */
  pairedName: RegExp
}

const BUNDLES: readonly MlxBundle[] = [
  {
    base: 'minimaxai/minimax-h3',
    title: 'Best tested setup for references',
    text: 'Makes clips from your own pictures, videos and sounds. At 480p it draws small first, then at full size with a motion fix. Faces and objects came out cleaner in our test.',
    roles: ['reference-model', 'reference-speed', 'reference-motion'],
    pairedRole: 'reference-motion',
    pairedName: /singularity/i,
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
  const paired = bundleOf(base)?.pairedRole

  return popularLorasOf(base).filter((lora) => {
    return isNil(paired) || lora.role !== paired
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
  const isPaired = bundle?.pairedName.test(`${source.repoId} ${source.label}`) === true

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

/** Turns the bundle on. A speed add-on that was off or replaced goes back to its default. */
export function bundleSettingsOf(settings: MlxRunSettings): MlxRunSettings {
  return { ...settings, isTwoSize: true, addOns: omit(settings.addOns, 'reference-speed') }
}
