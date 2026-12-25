import { type ConvertParams, convertWorkflow } from '@/core/comfy-convert/convert'

type Wire = readonly [from: number, slot: number, to: number, input: string, type: string]

interface NodeSpec {
  id: number
  type: string
  mode?: number
  title?: string
  pos?: [number, number]
  outputs?: string[]
  widgets?: unknown
}

interface GraphSpec {
  nodes: NodeSpec[]
  wires: Wire[]
}

/** Turns short node and wire lists into the saved ComfyUI format. */
export function workflow(spec: GraphSpec) {
  const nodes = spec.nodes.map((node) => {
    const wires = spec.wires.filter((wire) => {
      return wire[2] === node.id
    })

    return {
      id: node.id,
      type: node.type,
      title: node.title,
      mode: node.mode ?? 0,
      pos: node.pos ?? [0, 0],
      size: [10, 10],
      inputs: wires.map((wire) => {
        return { name: wire[3], type: wire[4], link: spec.wires.indexOf(wire) + 1 }
      }),
      outputs: (node.outputs ?? []).map((type) => {
        return { name: type, type, links: [] }
      }),
      widgets_values: node.widgets ?? [],
    }
  })

  const links = spec.wires.map((wire, index) => {
    const target = nodes.find((node) => {
      return node.id === wire[2]
    })

    const slot = target?.inputs.findIndex((input) => {
      return input.name === wire[3]
    })

    return [index + 1, wire[0], wire[1], wire[2], slot ?? 0, wire[4]]
  })

  return { nodes, links }
}

/** Runs the converter with readable, stable ids. */
export function run(value: unknown, extra: Partial<ConvertParams> = {}) {
  let count = 0

  return convertWorkflow({
    text: JSON.stringify(value),
    fileName: 'cat',
    newId: () => {
      count += 1

      return `id-${String(count)}`
    },
    ...extra,
  })
}

/** Converts, or fails the test when the workflow is refused. */
export function convert(value: unknown, extra: Partial<ConvertParams> = {}) {
  const result = run(value, extra)

  if (result.status !== 'converted') {
    throw new Error(`Not converted: ${result.status}`)
  }

  return result
}

/** A small text-to-image chain. Ids 1 to 5. */
export function textToImage(mode = 0): GraphSpec {
  return {
    nodes: [
      { id: 1, type: 'EmptyLatentImage', mode, outputs: ['LATENT'], widgets: [1024, 768, 1] },
      { id: 2, type: 'CLIPTextEncode', mode, outputs: ['CONDITIONING'], widgets: ['a cat'] },
      { id: 3, type: 'KSampler', mode, outputs: ['LATENT'], widgets: [7, 'fixed'] },
      { id: 4, type: 'VAEDecode', mode, outputs: ['IMAGE'] },
      { id: 5, type: 'SaveImage', mode },
    ],
    wires: [
      [1, 0, 3, 'latent_image', 'LATENT'],
      [2, 0, 3, 'positive', 'CONDITIONING'],
      [3, 0, 4, 'samples', 'LATENT'],
      [4, 0, 5, 'images', 'IMAGE'],
    ],
  }
}

export type Converted = ReturnType<typeof convert>

/** The type of the node that feeds one input in the converted copy. */
export function feeder(result: Converted, id: number, name: string) {
  const { nodes, links } = result.workflow

  const input = nodes
    .find((node) => {
      return node.id === id
    })
    ?.inputs?.find((item) => {
      return item.name === name
    })

  const link = links.find((item) => {
    return Array.isArray(item) && item[0] === input?.link
  })

  return nodes.find((node) => {
    return Array.isArray(link) && node.id === link[1]
  })?.type
}
