import { describe, expect, it } from 'vitest'

import { convert, feeder, run, textToImage, workflow } from './builder'

/** A pack that moves everything around in bundles of its own types, and can take them apart. */
const BUNDLE_PACK = {
  BoxPrompt: { input: { required: { positive: ['STRING', {}] } }, output: ['POSITIVE'] },
  BoxSettings: {
    input: {
      required: {
        width: ['INT', {}],
        height: ['INT', {}],
        duration: ['FLOAT', {}],
        seed: ['INT', {}],
      },
    },
    output: ['BOX_SETTINGS'],
  },
  BoxLoader: {
    input: { required: { image: [['a.png'], { image_upload: true }] } },
    output: ['BOX_IMAGE'],
  },
  BoxSampler: {
    input: {
      required: { positive: ['POSITIVE', {}], settings: ['BOX_SETTINGS', {}] },
      optional: { images: ['BOX_IMAGE', {}] },
    },
    output: ['BOX_VIDEO_PIPE'],
  },
  BoxSave: {
    input: { required: { pipe: ['BOX_VIDEO_PIPE', {}] } },
    output: [],
    output_node: true,
  },
}

const UNPACK = {
  Box_Unpack_Pipe: {
    input: { required: { pipe: ['BOX_VIDEO_PIPE', {}] } },
    output: ['MODEL', 'IMAGE', 'FLOAT', 'AUDIO'],
    output_name: ['model', 'frames', 'fps', 'audio'],
  },
}

function bundled() {
  return workflow({
    nodes: [
      { id: 1, type: 'BoxPrompt', outputs: ['POSITIVE'], widgets: ['a cat'] },
      { id: 2, type: 'BoxSettings', outputs: ['BOX_SETTINGS'], widgets: [848, 480, 3.5, 7] },
      { id: 3, type: 'BoxLoader', outputs: ['BOX_IMAGE'], widgets: ['a.png'] },
      { id: 4, type: 'BoxSampler', outputs: ['BOX_VIDEO_PIPE'] },
      { id: 5, type: 'BoxSave' },
    ],
    wires: [
      [1, 0, 4, 'positive', 'POSITIVE'],
      [2, 0, 4, 'settings', 'BOX_SETTINGS'],
      [3, 0, 4, 'images', 'BOX_IMAGE'],
      [4, 0, 5, 'pipe', 'BOX_VIDEO_PIPE'],
    ],
  })
}

describe('results in a private bundle', () => {
  it('adds the node of the pack that takes the video out', () => {
    const result = convert(bundled(), { objectInfo: { ...BUNDLE_PACK, ...UNPACK } })
    const [model] = result.models

    const end = result.workflow.nodes.find((node) => {
      return node.type === 'UPAIOutput'
    })

    const unpack = result.workflow.nodes.find((node) => {
      return node.type === 'Box_Unpack_Pipe'
    })

    expect(model).toMatchObject({ kind: 'video', inputs: ['prompt', 'size', 'length', 'seed'] })
    expect(feeder(result, end?.id ?? 0, 'images')).toBe('Box_Unpack_Pipe')
    expect(feeder(result, end?.id ?? 0, 'audio')).toBe('Box_Unpack_Pipe')
    expect(feeder(result, unpack?.id ?? 0, 'pipe')).toBe('BoxSampler')
    expect(feeder(result, 1, 'positive')).toBe('UPAIPrompt')
    expect(feeder(result, 2, 'duration')).toBe('UPAISettings')
  })

  it('leaves out a file that only the pack itself can hand over, and says so', () => {
    const [model] = convert(bundled(), { objectInfo: { ...BUNDLE_PACK, ...UNPACK } }).models

    expect(model?.inputs).not.toContain('image')
    expect(model?.notes.join(' ')).toContain('private bundle')
  })

  it('says what to do when nothing can take the result out', () => {
    expect(run(bundled(), { objectInfo: BUNDLE_PACK })).toMatchObject({
      error: expect.stringContaining('only its own pack can open') as string,
    })

    expect(run(bundled())).toMatchObject({
      error: expect.stringContaining('Install the pack') as string,
    })
  })
})

describe('values that travel together', () => {
  const CONTEXT = ['RGTHREE_CONTEXT', 'STRING', 'INT']

  /** The prompt and the width go through two Context nodes. */
  function throughContext() {
    const value = workflow({
      ...textToImage(),
      nodes: [
        ...textToImage().nodes,
        { id: 6, type: 'PrimitiveStringMultiline', outputs: ['STRING'], widgets: ['a cat'] },
        { id: 7, type: 'OtherPackInt', outputs: ['INT'], widgets: [640] },
        { id: 8, type: 'Context (rgthree)', outputs: CONTEXT },
        { id: 9, type: 'Context (rgthree)', outputs: CONTEXT },
      ],
      wires: [
        ...textToImage().wires,
        [6, 0, 8, 'text_pos_g', 'STRING'],
        [7, 0, 8, 'step_refiner', 'INT'],
        [8, 0, 9, 'base_ctx', 'RGTHREE_CONTEXT'],
        [9, 1, 2, 'text', 'STRING'],
        [9, 2, 1, 'width', 'INT'],
      ],
    })

    for (const node of value.nodes) {
      if (node.type.startsWith('Context')) {
        node.outputs = [
          { name: 'CONTEXT', type: 'RGTHREE_CONTEXT', links: [] },
          { name: 'TEXT_POS_G', type: 'STRING', links: [] },
          { name: 'STEP_REFINER', type: 'INT', links: [] },
        ]
      }
    }

    return value
  }

  it('finds the prompt and a number box of an unknown pack behind Context nodes', () => {
    const result = convert(throughContext())

    expect(result.models[0]?.inputs).toEqual(['prompt', 'size', 'seed'])
    expect(feeder(result, 8, 'text_pos_g')).toBe('UPAIPrompt')
    expect(feeder(result, 8, 'step_refiner')).toBe('UPAISettings')
  })
})

describe('save nodes with two ways in', () => {
  it('uses the one that has a wire', () => {
    const spec = textToImage()

    spec.nodes[4] = { id: 5, type: 'EitherSave' }
    spec.wires[3] = [4, 0, 5, 'images', 'IMAGE']

    const EitherSave = {
      input: { optional: { video: ['VIDEO', {}], images: ['IMAGE', {}], fps: ['FLOAT', {}] } },
      output: [],
      output_node: true,
    }

    const result = convert(workflow(spec), { objectInfo: { EitherSave } })

    const end = result.workflow.nodes.find((node) => {
      return node.type === 'UPAIOutput'
    })

    expect(feeder(result, end?.id ?? 0, 'images')).toBe('VAEDecode')
  })
})
