import { isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import { pair } from './canvas-groups'
import { closureOf } from './closure'
import { cutNodes } from './cut'
import { type FlatEdge, type FlatNode, type ModeOverrides } from './flat-graph'
import { FIRST_INPUT_SWITCHES, type MediaKind } from './node-table'
import {
  ask,
  MEDIA_ROLES,
  type MediaPlan,
  type MediaRole,
  type ModelContext,
  type ModelPlan,
} from './plan-types'
import { consumersOf, walkForward } from './prompt-role'
import { MODE_MUTED, nodeLabel, widgetValue } from './workflow'

const START_INPUT = /^(start_image|first_frame|first_image|start_frame)/

/** These nodes always put their one picture at the start of the clip. */
const FRAME_NODE = /ImgToVideo|ImageToVideo|I2V/
const END_INPUT = /^(end_image|last_frame|last_image|end_frame)/

export function planMedia(context: ModelContext, plan: ModelPlan): void {
  const loaders = [...plan.closure.nodes.values()]
    .filter((flat) => {
      return !isNil(flat.facts.loader)
    })
    .toSorted((left, right) => {
      return pair(left.node.pos)[1] - pair(right.node.pos)[1]
    })

  for (const flat of loaders) {
    if (plan.closure.nodes.has(flat.key)) {
      planLoader({ context, plan, flat, kind: flat.facts.loader?.kind ?? 'image' })
    }
  }

  if (plan.kind === 'video') {
    askFrameRoles(context, plan)
  }

  settleFrames(context, plan)
}

/** A clip has one start and one end. Two by answer is a mistake, two by name become references. */
function settleFrames(context: ModelContext, plan: ModelPlan): void {
  for (const role of ['start', 'end'] as const) {
    const extra = plan.media
      .filter((item) => {
        return item.role === role
      })
      .slice(1)

    const isAnswered = extra.some((item) => {
      return !isNil(context.answers[roleQuestion(context, item)])
    })

    if (isAnswered) {
      plan.blocked = `Two pictures are set as the ${role} frame. Pick one of them.`
    }

    for (const item of extra) {
      item.role = 'reference'
    }
  }
}

function roleQuestion(context: ModelContext, item: MediaPlan): string {
  return `${context.id}.role.${item.flat.key}`
}

interface LoaderParams {
  context: ModelContext
  plan: ModelPlan
  flat: FlatNode
  kind: MediaKind
}

/** Keeps a file input, or leaves it out when the pipeline runs without it. */
function planLoader(params: LoaderParams): void {
  const { plan, flat, kind } = params

  if (plan.kind === 'image' && kind !== 'image') {
    plan.blocked = `This part makes a picture from a ${kind} file, which the app does not support yet.`

    return
  }

  if (isSkipped(params)) {
    return
  }

  const role = pictureRole(params)
  const isCertain = plan.isUtility || !isNil(role) || isOnlyPicture(plan, kind)

  if (!isCertain && isLeftOut(params)) {
    return
  }

  plan.media.push({ flat, kind, role: role ?? 'reference' })

  if (kind === 'video') {
    noteVideoOptions(plan, flat)
  }
}

function pictureRole(params: LoaderParams): MediaRole | null {
  const { plan, flat, kind } = params

  if (kind !== 'image') {
    return null
  }

  return frameRole({ plan, flat, slot: 0 })
}

/** Leaves out a file that only its own pack can hand over, when the part also runs without it. */
function isSkipped(params: LoaderParams): boolean {
  const { plan, flat } = params

  if (!isPrivate(plan, flat) || !leaveOut(params)) {
    return false
  }

  plan.notes.push(
    `${nodeLabel(flat.node)} hands its file over in a private bundle, so the app runs without it.`,
  )

  return true
}

/** Everything the workflow reads from this loader has a type only its own pack can make. */
function isPrivate(plan: ModelPlan, flat: FlatNode): boolean {
  const rule = flat.facts.loader

  const used = plan.closure.edges.filter((edge) => {
    return edge.from.key === flat.key
  })

  return (
    isNil(rule?.imageInput) &&
    used.every((edge) => {
      return rule?.outputs[edge.slot] === 'none'
    })
  )
}

/** Switches a file off when the part also runs without it. */
function leaveOut(params: LoaderParams): boolean {
  const { context, plan } = params
  const without = modesWithout(params)

  if (isNil(without)) {
    return false
  }

  plan.modes = without
  plan.closure = closureOf({ graph: context.graph, modes: without, start: context.output })

  return true
}

/** Asks about an optional file. When it is not wanted, everything that needs it goes too. */
function isLeftOut(params: LoaderParams): boolean {
  const { context, plan } = params
  const without = modesWithout(params)

  if (isNil(without) || isKept(params, without)) {
    return false
  }

  plan.modes = without
  plan.closure = closureOf({ graph: context.graph, modes: without, start: context.output })

  return true
}

/** The one file a part is about is never optional. */
function isOnlyPicture(plan: ModelPlan, kind: MediaKind): boolean {
  const visual = [...plan.closure.nodes.values()].filter((other) => {
    const type = other.facts.loader?.kind

    return type === 'image' || type === 'video'
  })

  return kind !== 'audio' && visual.length === 1
}

/** Modes with one file switched off, or null when the part cannot run without it. */
function modesWithout(params: LoaderParams): ModeOverrides | null {
  const { context, plan, flat } = params

  return cutNodes({
    graph: context.graph,
    modes: plan.modes,
    start: context.output,
    off: new Map([[flat.key, MODE_MUTED]]),
  })
}

function isKept(params: LoaderParams, without: ModeOverrides): boolean {
  const { context, plan, flat, kind } = params
  const defaults: string[] = []

  if (kind !== 'audio' || !hasFallback(plan, without)) {
    defaults.push('keep')
  }

  return ask(context, {
    id: `${context.id}.input.${flat.key}`,
    kind: 'input',
    text: `Ask for the ${kind} from ${nodeLabel(flat.node)} #${flat.key}?`,
    options: [{ value: 'keep', label: 'Yes, always needed' }],
    isMulti: true,
    defaults,
  }).includes('keep')
}

function noteVideoOptions(plan: ModelPlan, flat: FlatNode): void {
  const rate = Number(widgetValue(flat.node, { index: 1, name: 'force_rate' }))
  const cap = Number(widgetValue(flat.node, { index: 4, name: 'frame_load_cap' }))

  if (rate > 0) {
    plan.notes.push(`The clip keeps its own frame rate. The workflow forced ${String(rate)} fps.`)
  }

  if (cap > 0) {
    plan.notes.push(`The whole clip is used. The workflow stopped after ${String(cap)} frames.`)
  }
}

interface FrameRoleParams {
  plan: ModelPlan
  flat: FlatNode
  slot: number
}

/** Start or end frame, when the workflow names the input that way. */
export function frameRole(params: FrameRoleParams): MediaRole | null {
  const { plan, flat, slot } = params

  if (plan.kind !== 'video') {
    return null
  }

  let role: MediaRole | null = null

  walkForward({
    consumers: consumersOf(plan.closure),
    start: flat,
    slot,
    visit: (edge: FlatEdge) => {
      const isFirstFrame = FRAME_NODE.test(edge.to.node.type) && /^images?$/.test(edge.input.name)

      if (START_INPUT.test(edge.input.name) || isFirstFrame) {
        role ??= 'start'
      } else if (END_INPUT.test(edge.input.name)) {
        role ??= 'end'
      }

      return !isNil(role) || edge.to.facts.isSampler
    },
  })

  return role
}

function askFrameRoles(context: ModelContext, plan: ModelPlan): void {
  const pictures = plan.media.filter((item) => {
    return item.kind === 'image' && item.role === 'reference'
  })

  for (const [index, item] of pictures.entries()) {
    let fallback: MediaRole = 'reference'

    const hasStart = plan.media.some((other) => {
      return other.role === 'start'
    })

    if (index === 0 && !hasStart) {
      fallback = 'start'
    }

    const [answer] = ask(context, {
      id: roleQuestion(context, item),
      kind: 'role',
      text: `What is the picture in ${nodeLabel(item.flat.node)} #${item.flat.key}?`,
      options: [
        { value: 'start', label: 'Start frame' },
        { value: 'end', label: 'End frame' },
        { value: 'reference', label: 'Reference' },
      ],
      isMulti: false,
      defaults: [fallback],
    })

    if (isOneOf(MEDIA_ROLES, answer)) {
      item.role = answer
    }
  }
}

/** True when a switch in the workflow has another source ready, so the author planned for no file. */
function hasFallback(plan: ModelPlan, without: ModeOverrides): boolean {
  return plan.closure.edges.some((edge) => {
    return (
      FIRST_INPUT_SWITCHES.includes(edge.to.node.type) &&
      without.get(edge.from.key) === MODE_MUTED &&
      without.get(edge.to.key) !== MODE_MUTED
    )
  })
}
