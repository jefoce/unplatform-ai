import { describe, expect, it } from 'vitest'

import { convert, feeder, textToImage, workflow } from './builder'

describe('rules read from ComfyUI', () => {
  const INFO = {
    NewEncoder: {
      input: { required: { clip: ['CLIP', {}], prompt: ['STRING', { multiline: true }] } },
      output: ['CONDITIONING'],
    },
    NewLatent: {
      input: {
        required: {
          width: ['INT', { default: 512 }],
          height: ['INT', { default: 512 }],
          length: ['INT', { default: 97, step: 8 }],
        },
      },
      output: ['LATENT'],
    },
    NewSaver: {
      input: { required: { images: ['IMAGE', {}], fps: ['FLOAT', {}] } },
      output: [],
      output_node: true,
    },
  }

  it('connects nodes that no table lists', () => {
    const spec = textToImage()

    spec.nodes[0] = { id: 1, type: 'NewLatent', outputs: ['LATENT'], widgets: [1280, 704, 97] }
    spec.nodes[1] = { id: 2, type: 'NewEncoder', outputs: ['CONDITIONING'], widgets: ['a cat'] }
    spec.nodes[4] = { id: 5, type: 'NewSaver', widgets: [24] }
    spec.nodes.push({ id: 6, type: 'CLIPLoader', outputs: ['CLIP'] })
    spec.wires.push([6, 0, 2, 'clip', 'CLIP'])
    const result = convert(workflow(spec), { objectInfo: INFO })

    expect(result.models[0]).toMatchObject({
      kind: 'video',
      inputs: ['prompt', 'size', 'length', 'seed'],
    })

    expect(feeder(result, 1, 'length')).toBe('UPAISettings')
    expect(feeder(result, 2, 'prompt')).toBe('UPAIPrompt')
  })
})

describe('utility parts', () => {
  it('turns an upscaler into a tool and selects it', () => {
    const spec = {
      nodes: [
        { id: 1, type: 'LoadImage', outputs: ['IMAGE', 'MASK'] },
        { id: 2, type: 'ImageUpscaleWithModel', outputs: ['IMAGE'] },
        { id: 3, type: 'SaveImage' },
      ],
      wires: [
        [1, 0, 2, 'image', 'IMAGE'],
        [2, 0, 3, 'images', 'IMAGE'],
      ] as const,
    }

    const [model] = convert(workflow({ ...spec, wires: [...spec.wires] })).models

    expect(model).toMatchObject({ role: 'upscale', isSelected: true, inputs: ['image'] })
  })
})

describe('subgraphs', () => {
  const ID = '11111111-1111-4111-8111-111111111111'

  /** A text-to-image subgraph whose fields sit on the outside, in the older saved form. */
  function boxed() {
    const inner = workflow(textToImage())

    return {
      nodes: [
        {
          id: 20,
          type: ID,
          mode: 0,
          inputs: [],
          outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [50] }],
          widgets_values: [],
        },
        {
          id: 21,
          type: 'SaveImage',
          mode: 0,
          inputs: [{ name: 'images', type: 'IMAGE', link: 50 }],
        },
      ],
      links: [[50, 20, 0, 21, 0, 'IMAGE']],
      definitions: {
        subgraphs: [
          {
            id: ID,
            name: 'Text to image',
            inputs: [{ id: 'w', name: 'width', type: 'INT', linkIds: [60] }],
            // The slot on link 61 is wrong on purpose. The port list is what counts.
            outputs: [{ id: 'o', name: 'IMAGE', type: 'IMAGE', linkIds: [61] }],
            nodes: inner.nodes
              .filter((node) => {
                return node.id < 5
              })
              .map((node) => {
                if (node.id !== 1) {
                  return node
                }

                return {
                  ...node,
                  inputs: [{ name: 'width', type: 'INT', link: 60, widget: { name: 'width' } }],
                }
              }),
            links: [
              ...inner.links.slice(0, 3).map(([id, from, slot, to, input, type]) => {
                return {
                  id: Number(id),
                  origin_id: Number(from),
                  origin_slot: Number(slot),
                  target_id: Number(to),
                  target_slot: Number(input),
                  type,
                }
              }),
              { id: 60, origin_id: -10, origin_slot: 0, target_id: 1, target_slot: 0, type: 'INT' },
              {
                id: 61,
                origin_id: 4,
                origin_slot: 0,
                target_id: -20,
                target_slot: 7,
                type: 'IMAGE',
              },
            ],
          },
        ],
      },
    }
  }

  it('drives a field on the outside and keeps the saved size', () => {
    const result = convert(boxed())

    const settings = result.workflow.nodes.find((node) => {
      return node.type === 'UPAISettings'
    })

    expect(result.models[0]?.inputs).toEqual(['prompt', 'size', 'seed'])
    expect(feeder(result, 20, 'width')).toBe('UPAISettings')
    expect(settings?.widgets_values).toContain('768 4:3 = 1024x768')
  })
})
