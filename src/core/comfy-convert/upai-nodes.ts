import { type GraphEditor } from './edit'
import { type FlatNode, type Scope } from './flat-graph'
import { NODES, type UpaiNode, type UpaiNodeType } from './upai-shapes'

interface PlaceParams {
  editor: GraphEditor
  scope: Scope
  type: UpaiNodeType
  widgets: unknown[]
  pos: [number, number]
}

export function placeNode(params: PlaceParams): FlatNode {
  const { editor, scope, type, widgets, pos } = params
  const shape: UpaiNode = NODES[type]

  return editor.addNode({
    scope,
    type,
    inputs: [
      ...shape.inputs,
      ...shape.widgets.map(([name, kind]) => {
        return { name, type: kind, isWidget: true }
      }),
    ],
    outputs: [...shape.outputs],
    widgets,
    pos,
    size: [...shape.size],
  })
}
