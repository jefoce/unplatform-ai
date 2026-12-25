import { isEmpty, isNil, partition, sortBy, sumBy } from 'lodash-es'

import { isInGroup, tidyName, topNode } from './canvas-groups'
import { type Closure, closureOf } from './closure'
import { cutNodes } from './cut'
import { allOn, type ModeOverrides } from './flat-graph'
import { FIRST_INPUT_SWITCHES, TEXT_BUILDERS } from './node-table'
import { ask, type ModelContext, type QuestionOption } from './plan-types'
import { MODE_BYPASSED, MODE_MUTED, type WorkflowGroup, type WorkflowNode } from './workflow'

/** Named boxes on the canvas that take part in this result, without the one around everything. */
function findExtras(context: ModelContext, params: ExtrasParams): ExtraGroup[] {
  const { graph, output } = context
  const { main, all } = params
  const end = topNode(graph, output)

  const tops = new Set(
    [...all.touched].map((key) => {
      return key.split(':')[0]
    }),
  )

  const extras = (graph.workflow.groups ?? []).map((group, index) => {
    const members = [...graph.root.nodes.values()].filter((node) => {
      return tops.has(String(node.id)) && isInGroup(node, group)
    })

    return { id: String(index), group, members }
  })

  // Plain prompt boxes go last, so a prompt builder is dropped before the prompt itself.
  return sortBy(
    extras.filter(({ group, members }) => {
      return group !== main && !isEmpty(members) && !members.includes(end)
    }),
    ({ members }) => {
      return promptWeight(members)
    },
  )
}

interface ExtrasParams {
  main: WorkflowGroup | null
  all: Closure
}

/** Decides which nodes run. Extra steps that can be left out are offered, and stay off by default. */
export function chooseModes(context: ModelContext, main: WorkflowGroup | null): ModeOverrides {
  const { graph, cluster, output } = context

  if (!cluster.isSavedOff) {
    return new Map()
  }

  const modes = allOn(graph)
  const all = closureOf({ graph, modes, start: output })
  const extras = findExtras(context, { main, all })
  const choices = findChoices(all, extras)
  const decided = new Set(choices.flat())

  const chosen = choices.reduce<Map<string, number>>((current, choice) => {
    return pickOne({ context, choice, modes: current })
  }, modes)

  const open = extras.filter((extra) => {
    return !decided.has(extra)
  })

  return dropExtras({ context, extras: open, modes: chosen })
}

interface DropParams {
  context: ModelContext
  extras: ExtraGroup[]
  modes: Map<string, number>
}

function withoutExtra(params: DropParams, extra: ExtraGroup): Map<string, number> | null {
  const { context, modes } = params
  const off = offMap(extra.members, MODE_BYPASSED)

  return cutNodes({ graph: context.graph, modes, start: context.output, off })
}

/** Asks which extra steps to keep and switches the others off. */
function dropExtras(params: DropParams): ModeOverrides {
  const { context, extras } = params

  const [removable, needed] = partition(extras, (extra) => {
    return !isNil(withoutExtra(params, extra))
  })

  for (const extra of needed.filter((item) => {
    return hasLoader(context, item)
  })) {
    context.notes.push(
      `${toOption(extra).label} stays on, because other steps in that box are needed.`,
    )
  }

  if (isEmpty(removable)) {
    return params.modes
  }

  const answer = ask(context, {
    id: `${context.id}.extras`,
    kind: 'extras',
    text: 'Extra steps to keep on',
    options: removable.map(toOption),
    isMulti: true,
    defaults: [],
  })

  return removable.reduce((modes, extra) => {
    if (answer.includes(extra.id)) {
      return modes
    }

    return withoutExtra({ ...params, modes }, extra) ?? modes
  }, params.modes)
}

function hasLoader(context: ModelContext, extra: ExtraGroup): boolean {
  return extra.members.some((node) => {
    return !isNil(context.graph.nodes.get(String(node.id))?.facts.loader)
  })
}

interface ExtraGroup {
  id: string
  group: WorkflowGroup
  members: WorkflowNode[]
}

function toOption(extra: ExtraGroup): QuestionOption {
  return { value: extra.id, label: tidyName(extra.group.title ?? 'Group') }
}

interface PickOneParams {
  context: ModelContext
  choice: ExtraGroup[]
  modes: Map<string, number>
}

/** Keeps one of several alternatives. The rest are muted, so their switch skips them. */
function pickOne(params: PickOneParams): Map<string, number> {
  const { context, choice, modes } = params
  const { graph, output } = context

  const ids = choice.map((extra) => {
    return extra.id
  })

  const [first] = choice.toSorted((left, right) => {
    return promptWeight(right.members) - promptWeight(left.members)
  })

  const [answer] = ask(context, {
    id: `${context.id}.choice.${ids.join('-')}`,
    kind: 'choice',
    text: 'Pick one',
    options: choice.map(toOption),
    isMulti: false,
    defaults: [first?.id ?? ''],
  })

  let current = modes

  for (const extra of choice) {
    if (extra.id !== answer) {
      const off = offMap(extra.members, MODE_MUTED)

      current = cutNodes({ graph, modes: current, start: output, off }) ?? current
    }
  }

  return current
}

/** Groups that feed the same first-one-wins switch are alternatives, not extras. */
function findChoices(all: Closure, extras: ExtraGroup[]): ExtraGroup[][] {
  const choices = new Map<string, ExtraGroup[]>()

  for (const flat of all.nodes.values()) {
    if (!FIRST_INPUT_SWITCHES.includes(flat.node.type)) {
      continue
    }

    const groups = all.edges
      .filter((edge) => {
        return edge.to.key === flat.key
      })
      .map((edge) => {
        const top = edge.from.key.split(':')[0]

        return extras.find((extra) => {
          return extra.members.some((node) => {
            return String(node.id) === top
          })
        })
      })

    const known = extras.filter((extra) => {
      return groups.includes(extra)
    })

    if (known.length > 1 && !groups.includes(undefined)) {
      choices.set(
        known
          .map((extra) => {
            return extra.id
          })
          .join(),
        known,
      )
    }
  }

  return [...choices.values()]
}

function promptWeight(members: WorkflowNode[]): number {
  return sumBy(members, (node) => {
    return Number(/String|Text/.test(node.type) && !TEXT_BUILDERS.includes(node.type))
  })
}

function offMap(members: WorkflowNode[], mode: number): Map<string, number> {
  return new Map(
    members.map((node) => {
      return [String(node.id), mode]
    }),
  )
}
