import { type GraphEditor } from './edit'
import { type FlatGraph, type FlatNode, type FlatSource, type Scope } from './flat-graph'
import { type ModelPlan } from './plan-types'
import { type UpaiNodeType } from './upai-shapes'

export interface ApplyParams {
  graph: FlatGraph
  editor: GraphEditor
  model: ModelPlan
  name: string

  /** Id the pack uses. Unique inside this workflow. */
  modelId: string
  index: number
}

interface NewNode {
  scope: Scope
  type: UpaiNodeType
  widgets: unknown[]
}

export interface ModelBuild extends ApplyParams {
  counts: Record<'image' | 'video' | 'audio', number>
  frames: Set<'start' | 'end'>
  place: (node: NewNode) => FlatNode
}

export function freeCorner(graph: FlatGraph): [number, number] {
  let left = 0
  let bottom = 0

  for (const group of graph.workflow.groups ?? []) {
    left = Math.min(left, group.bounding[0] ?? 0)
    bottom = Math.max(bottom, (group.bounding[1] ?? 0) + (group.bounding[3] ?? 0))
  }

  return [left, bottom + 300]
}

export function isUsed(model: ModelPlan, source: FlatSource): boolean {
  return model.closure.edges.some((edge) => {
    return edge.from.key === source.from.key && edge.slot === source.slot
  })
}

interface PlacedPicture {
  node: FlatNode
  imageIndex: number

  /** Output slot that says whether a picture was sent. */
  present: number
}

interface PictureParams {
  scope: Scope
  role: 'reference' | 'start' | 'end'
  isRequired: boolean
}

export function placePicture(build: ModelBuild, params: PictureParams): PlacedPicture {
  const { scope, role, isRequired } = params

  if (role !== 'reference' && !build.frames.has(role)) {
    build.frames.add(role)
    let type: UpaiNodeType = 'UPAIStartFrame'

    if (role === 'end') {
      type = 'UPAIEndFrame'
    }

    return {
      node: build.place({ scope, type, widgets: [isRequired, ''] }),
      imageIndex: 1,
      present: 1,
    }
  }

  build.counts.image += 1
  const index = build.counts.image

  return {
    node: build.place({ scope, type: 'UPAIImageRef', widgets: [index, isRequired, ''] }),
    imageIndex: index,
    present: 2,
  }
}
