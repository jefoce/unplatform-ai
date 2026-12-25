import { compact, isNil, isNull, sortBy } from 'lodash-es'

import type { UpaiReferenceCounts } from '../protocol/upai'
import type { MlxInstalledModel } from './installed-model'
import type { LoraRole } from './lora-roles'

/** Files one run takes with an add-on for references. */
export interface ReferenceSpec {
  counts: UpaiReferenceCounts

  /** Of all kinds together. */
  total: number
}

const count = (max: number) => {
  return { max, required: 0 }
}

/**
 * From the makers: LTX-2.5-Multiple-Subject-Reference takes five pictures and two voices, MiniMax-H3
 * nine pictures, three videos and three sounds, twelve in all. Lightricks gives no number for a
 * sheet. Six is ours, because more panels leave too little room for each.
 */
const REFERENCE_SPECS: Readonly<Partial<Record<LoraRole, ReferenceSpec>>> = {
  slots: { counts: { image: count(5), video: count(0), audio: count(2) }, total: 7 },
  sheet: { counts: { image: count(6), video: count(0), audio: count(0) }, total: 6 },
  'reference-model': { counts: { image: count(9), video: count(3), audio: count(3) }, total: 12 },
}

const KIND_WORDS = [
  ['image', 'picture'],
  ['video', 'video'],
  ['audio', 'sound'],
] as const

/** "References in one clip: 5 pictures, 2 sounds, up to 7 in all." */
export function referenceText(spec: ReferenceSpec): string {
  const taken = KIND_WORDS.filter(([kind]) => {
    return spec.counts[kind].max > 0
  }).map(([kind, word]) => {
    return `${spec.counts[kind].max} ${word}s`
  })

  return `References in one clip: ${taken.join(', ')}, up to ${spec.total} in all.`
}

type AddOnChoiceId = 'references' | 'reference-speed' | 'detail' | 'decoder'

/** Add-ons of one choice exclude each other. The settings window shows one menu for each. */
export interface AddOnChoice {
  id: AddOnChoiceId
  label: string

  /** The first one is the default. */
  roles: readonly LoraRole[]

  /** Name of the choice that uses none. */
  offLabel: string

  /** Used while the user has not chosen. A detail pass costs minutes, so it waits to be asked for. */
  isOnByDefault: boolean
}

export const ADD_ON_CHOICES: readonly AddOnChoice[] = [
  {
    id: 'references',
    label: 'References',
    roles: ['slots', 'sheet'],
    offLabel: 'Off',
    isOnByDefault: true,
  },
  {
    id: 'reference-speed',
    label: 'Speed with references',
    roles: ['reference-speed'],
    offLabel: 'Off: all steps of the model, much slower',
    isOnByDefault: true,
  },
  {
    id: 'detail',
    label: 'Detail pass after every clip',
    roles: ['detail'],
    offLabel: 'Off',
    isOnByDefault: false,
  },
  {
    id: 'decoder',
    label: 'Picture decoder',
    roles: ['decoder'],
    offLabel: 'The one of the model',
    // Takes no more time or memory, so whoever downloads it wants it.
    isOnByDefault: true,
  },
]

/** The others only read references. */
const ALWAYS_USED = new Set<AddOnChoiceId>(['detail', 'decoder'])

/** What the menus read. Both an installed model and its view in Settings have it. */
type AddOnModel = Pick<MlxInstalledModel, 'id' | 'base' | 'lora' | 'settings'>

function roleOf(model: AddOnModel): LoraRole | null {
  return model.lora?.role ?? null
}

interface AddOnContext<T> {
  model: AddOnModel
  installed: readonly T[]
}

/** Ready add-ons of a model that belong to one choice, in the order of its roles. */
export function addOnsOf<T extends AddOnModel>(choice: AddOnChoice, context: AddOnContext<T>): T[] {
  const { model, installed } = context

  const found = installed.filter((item) => {
    const role = roleOf(item)
    const isSameBase = item.lora?.base.toLowerCase() === model.base.toLowerCase()

    return isSameBase && !isNil(role) && choice.roles.includes(role)
  })

  return sortBy(found, (item) => {
    return choice.roles.findIndex((role) => {
      return role === roleOf(item)
    })
  })
}

/** The chosen add-on of one menu, or the first one while nothing was chosen. */
export function activeAddOnOf<T extends AddOnModel>(
  choice: AddOnChoice,
  context: AddOnContext<T>,
): T | null {
  const ready = addOnsOf(choice, context)
  const chosen = context.model.settings.addOns?.[choice.id]

  if (isNull(chosen)) {
    return null
  }

  const found = ready.find((item) => {
    return item.id === chosen
  })

  if (!isNil(found)) {
    return found
  }

  // A deleted add-on leaves its id behind, and the default takes over.
  if (!choice.isOnByDefault) {
    return null
  }

  return ready[0] ?? null
}

function withRole<T extends AddOnModel>(context: AddOnContext<T>, role: LoraRole): T | null {
  const { model, installed } = context

  const found = installed.find((item) => {
    const isSameBase = item.lora?.base.toLowerCase() === model.base.toLowerCase()

    return isSameBase && roleOf(item) === role
  })

  return found ?? null
}

/**
 * The motion fix, when the model can draw in two sizes. The two were tested as a pair: alone, the
 * fix made faces worse. They need the speed add-on, whose sampler adds fresh noise after every step.
 */
export function twoSizeAddOnOf<T extends AddOnModel>(context: AddOnContext<T>): T | null {
  const hasSpeed = ADD_ON_CHOICES.some((choice) => {
    return (
      choice.id === 'reference-speed' && activeAddOnOf(choice, context)?.lora?.isRenoised === true
    )
  })

  if (!hasSpeed || isNil(withRole(context, 'reference-model'))) {
    return null
  }

  return withRole(context, 'reference-motion')
}

/** Every add-on a run with references loads, or a run without any. */
export function runAddOnsOf<T extends AddOnModel>(
  context: AddOnContext<T>,
  hasReferences: boolean,
): T[] {
  const wanted = ADD_ON_CHOICES.filter((choice) => {
    return hasReferences || ALWAYS_USED.has(choice.id)
  })

  const active = compact(
    wanted.map((choice) => {
      return activeAddOnOf(choice, context)
    }),
  )

  if (!hasReferences) {
    return active
  }

  const found = compact([withRole(context, 'reference-model'), ...active])

  if (context.model.settings.isTwoSize !== true) {
    return found
  }

  return compact([...found, twoSizeAddOnOf(context)])
}

/** What a model takes with the add-ons that are on. Null when it takes no references. */
export function referenceSpecOf<T extends AddOnModel>(
  model: AddOnModel,
  installed: readonly T[],
): ReferenceSpec | null {
  const specs = runAddOnsOf({ model, installed }, true).map((item) => {
    const role = roleOf(item)

    if (isNil(role)) {
      return null
    }

    return REFERENCE_SPECS[role]
  })

  return compact(specs)[0] ?? null
}
