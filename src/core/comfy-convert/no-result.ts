import { isEmpty, isNil } from 'lodash-es'

import type { FlatGraph, FlatNode } from './flat-graph'
import type { ObjectInfo } from './node-facts'
import { CANVAS_NODES } from './node-table'
import { nodeLabel, typeText } from './workflow'

const NO_RESULT =
  'No picture or video result was found. Add a Save Image or Save Video node, then try again.'

const VISUAL = /IMAGE|VIDEO|LATENT|MASK/

const VISUAL_NAME = /image|video|picture|frames/i

const SAVER = /save|output|preview|combine/i

/** What a workflow makes when it makes no picture or video, checked in this order. */
const OTHER_MEDIA: readonly (readonly [string, RegExp])[] = [
  ['3D models', /3D|MESH|GLB|TRIMESH|SPLAT/i],
  ['sound', /AUDIO/i],
  ['text', /STRING|TEXT/i],
]

/** Nodes that nothing else uses. */
function endNodes(graph: FlatGraph): FlatNode[] {
  return [...graph.nodes.values()].filter((flat) => {
    const isUsed = (flat.node.outputs ?? []).some((output) => {
      return !isEmpty(output.links ?? [])
    })

    return !isUsed && !CANVAS_NODES.includes(flat.node.type)
  })
}

function linkedTypes(flat: FlatNode): string[] {
  return (flat.node.inputs ?? [])
    .filter((input) => {
      return !isNil(input.link)
    })
    .map((input) => {
      return typeText(input.type)
    })
}

/** Says why no result was found, so people do not add a save node that cannot help. */
export function noResultReason(graph: FlatGraph, objectInfo: ObjectInfo): string {
  const ends = endNodes(graph)

  for (const flat of ends) {
    const packed = linkedTypes(flat).find((type) => {
      return /PIPE/.test(type)
    })

    if (!isNil(packed) && SAVER.test(flat.node.type)) {
      if (!Object.hasOwn(objectInfo, flat.node.type)) {
        return `${nodeLabel(flat.node)} belongs to a node pack this ComfyUI does not have. Install the pack, then try again.`
      }

      return `${nodeLabel(flat.node)} gets its result as one ${packed} bundle that only its own pack can open. Add a node that takes the picture or video out of it, then try again.`
    }
  }

  // An end node nobody knows can still show a picture or video, so do not call it something else.
  const isMaybeVisual = ends.some((flat) => {
    const types = linkedTypes(flat).join(',')

    return (
      VISUAL.test(types) ||
      (VISUAL_NAME.test(flat.node.type) && !/TEXT|STRING/i.test(flat.node.type))
    )
  })

  if (isMaybeVisual) {
    return NO_RESULT
  }

  const found = OTHER_MEDIA.find(([, pattern]) => {
    return ends.some((flat) => {
      return [flat.node.type, ...linkedTypes(flat)].some((name) => {
        return pattern.test(name)
      })
    })
  })

  if (isNil(found)) {
    return NO_RESULT
  }

  return `This workflow makes ${found[0]}. The app can use workflows that make pictures or videos.`
}
