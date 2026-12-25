import { describe, expect, it } from 'vitest'

import { expansionProblem } from '@/core/comfy-convert/limits'
import { parseWorkflow } from '@/core/comfy-convert/workflow'

import { convert, type Converted, feeder, run, textToImage, workflow } from './builder'

function resultId(result: Converted): number {
  return (
    result.workflow.nodes.find((node) => {
      return node.type === 'UPAIOutput'
    })?.id ?? 0
  )
}

function twoInputs(name: string) {
  return {
    input: { required: { [name]: ['IMAGE', {}], mask: ['MASK', {}] } },
    output: ['IMAGE'],
    api_node: true,
  }
}

describe('a node that changed since the file was saved', () => {
  const MASK_MAKER = { input: { required: {} }, output: ['MASK'] }

  const spec = {
    nodes: [
      { id: 1, type: 'LoadImage', outputs: ['IMAGE'] },
      { id: 2, type: 'TwoInputs', outputs: ['IMAGE'] },
      { id: 3, type: 'SaveImage' },
    ],
    wires: [
      [1, 0, 2, 'image', 'IMAGE'],
      [2, 0, 3, 'images', 'IMAGE'],
    ] satisfies ReturnType<typeof textToImage>['wires'],
  }

  it.each([
    ['the same names', 'image', { MakeMask: MASK_MAKER }],
    ['another name', 'renamed', { MakeMask: MASK_MAKER }],
    ['no node that makes a mask', 'image', {}],
  ])('still needs its mask and still costs money, with %s', (_, name, others) => {
    const objectInfo = { TwoInputs: twoInputs(name), ...others }

    expect(run(workflow(spec), { objectInfo })).toMatchObject({
      status: 'nothing',
      models: [
        {
          blocked: expect.stringMatching(/needs "(mask|renamed)"/) as string,
          notes: expect.arrayContaining([expect.stringContaining('paid service')]) as string[],
        },
      ],
    })
  })

  it('says so when only the names differ', () => {
    const TwoInputs = { input: { optional: { photo: ['IMAGE', {}] } }, output: ['IMAGE'] }
    const [model] = convert(workflow(spec), { objectInfo: { TwoInputs } }).models

    expect(model?.notes.join(' ')).toContain('another version of TwoInputs')
  })
})

describe('a bundle with more than one picture or video', () => {
  const spec = {
    nodes: [
      { id: 1, type: 'BoxPrompt', outputs: ['POSITIVE'], widgets: ['a cat'] },
      { id: 2, type: 'BoxSampler', outputs: ['BOX_PIPE'] },
      { id: 3, type: 'BoxSave' },
    ],
    wires: [
      [1, 0, 2, 'positive', 'POSITIVE'],
      [2, 0, 3, 'pipe', 'BOX_PIPE'],
    ] satisfies ReturnType<typeof textToImage>['wires'],
  }

  type Port = readonly [name: string, type: string]

  function pack(ports: readonly Port[]) {
    return {
      BoxPrompt: { input: { required: { positive: ['STRING', {}] } }, output: ['POSITIVE'] },
      BoxSampler: { input: { required: { positive: ['POSITIVE', {}] } }, output: ['BOX_PIPE'] },
      BoxSave: { input: { required: { pipe: ['BOX_PIPE', {}] } }, output: [], output_node: true },
      Box_Unpack: {
        input: { required: { pipe: ['BOX_PIPE', {}] } },
        output: ports.map(([, type]) => {
          return type
        }),
        output_name: ports.map(([name]) => {
          return name
        }),
      },
    }
  }

  const THUMBNAIL: Port = ['thumbnail', 'IMAGE']
  const FINAL: Port = ['final_video', 'VIDEO']
  const FRAMES: Port = ['frames', 'IMAGE']
  const RATE: Port = ['fps', 'FLOAT']

  it.each([[[THUMBNAIL, FINAL]], [[FINAL, THUMBNAIL]]])(
    'takes the video, not the thumbnail, in any order',
    (ports) => {
      const result = convert(workflow(spec), { objectInfo: pack(ports) })

      expect(result.models[0]?.kind).toBe('video')
      expect(result.questions).toEqual([])
      expect(feeder(result, resultId(result), 'video')).toBe('Box_Unpack')
    },
  )

  it('treats frames with a frame rate as a video', () => {
    const result = convert(workflow(spec), { objectInfo: pack([FRAMES, RATE]) })

    expect(result.models[0]?.kind).toBe('video')
    expect(feeder(result, resultId(result), 'images')).toBe('Box_Unpack')
  })

  it('asks when two outputs could be the result, and follows the answer', () => {
    const objectInfo = pack([['image', 'IMAGE'], FINAL])
    const [question] = convert(workflow(spec), { objectInfo }).questions
    const answers = { [question?.id ?? '']: ['final_video (video)'] }

    expect(question?.options).toHaveLength(2)
    expect(convert(workflow(spec), { objectInfo }).models[0]?.kind).toBe('image')
    expect(convert(workflow(spec), { objectInfo, answers }).models[0]?.kind).toBe('video')
  })
})

/** The latent reaches the sampler only through "Anything Everywhere". */
function hidden(rows: unknown[], extraNode?: object) {
  const value = workflow(textToImage())

  value.links = value.links.filter((link) => {
    return link[0] !== 1
  })

  const nodes = [
    ...value.nodes,
    {
      id: 20,
      type: 'Anything Everywhere',
      mode: 0,
      inputs: [{ name: 'anything', type: 'LATENT', link: 50 }],
    },
    ...[extraNode ?? []].flat(),
  ]

  const links = [...value.links, [50, 1, 0, 20, 0, 'LATENT']]

  return { nodes, links, extra: { ue_links: rows } }
}

describe('damaged lists of hidden connections', () => {
  const ROW = { downstream: 3, downstream_slot: 0, upstream: 1, upstream_slot: 0, type: 'LATENT' }

  it.each([[[]], [[{}]], [[{ ...ROW, upstream: 99 }]], [[{ ...ROW, downstream_slot: 9 }]]])(
    'refuses a file whose list leaves a needed input empty: %j',
    (rows) => {
      expect(run(hidden(rows))).toMatchObject({
        status: 'invalid',
        error: expect.stringContaining('save it again') as string,
      })
    },
  )

  it('adds one wire for a row that is listed twice', () => {
    const result = convert(hidden([ROW, { ...ROW, upstream: '1' }]))
    const links = result.workflow.links as unknown[][]

    const incoming = links.filter((link) => {
      return link[3] === 3 && link[4] === 0
    })

    expect(incoming).toHaveLength(1)
    expect(feeder(result, 3, 'latent_image')).toBe('EmptyLatentImage')
  })

  it('refuses two different senders for one input', () => {
    const other = { id: 30, type: 'OtherLatent', mode: 0, outputs: [{ name: 'L', type: 'LATENT' }] }

    expect(run(hidden([ROW, { ...ROW, upstream: 30 }], other))).toMatchObject({
      status: 'invalid',
      error: expect.stringContaining('two different things') as string,
    })
  })

  it('warns about a row that points at nothing when the rest is complete', () => {
    expect(convert(hidden([ROW, { ...ROW, downstream_slot: 9 }])).warnings[0]).toContain(
      'keep their saved values',
    )
  })
})

describe('files with far too much wiring', () => {
  it('refuses one node with an endless input list instead of crashing', () => {
    const value = workflow(textToImage())

    const inputs = Array.from({ length: 140_000 }, () => {
      return { name: 'x', type: 'INT', link: null }
    })

    value.nodes.push({ ...(value.nodes[0] as (typeof value.nodes)[number]), id: 9, inputs: [] })
    Object.assign(value.nodes.at(-1) ?? {}, { inputs })

    expect(run(value)).toMatchObject({
      status: 'invalid',
      error: expect.stringContaining('too large') as string,
    })
  })

  it('counts the wiring of every placed subgraph', () => {
    const inner = workflow(textToImage())
    const id = '11111111-1111-4111-8111-111111111111'

    const parsed = parseWorkflow(
      JSON.stringify({
        nodes: [
          { id: 1, type: id },
          { id: 2, type: id },
        ],
        definitions: { subgraphs: [{ id, nodes: inner.nodes, links: [] }] },
      }),
    )

    // One copy has 4 inputs and 4 outputs.
    const problem = (wiring: number) => {
      return parsed.ok ? expansionProblem(parsed.workflow, { nodes: 100, wiring }) : 'invalid'
    }

    expect(problem(16)).toBeNull()
    expect(problem(15)).toContain('too large')
  })
})

describe('what a workflow makes', () => {
  it('does not call an unknown picture node text', () => {
    const value = workflow({
      nodes: [
        { id: 1, type: 'LoadImage', outputs: ['IMAGE'] },
        { id: 2, type: 'UnknownSink' },
        { id: 3, type: 'TextPreview' },
      ],
      wires: [[1, 0, 2, 'image', 'IMAGE']],
    })

    expect(run(value)).toMatchObject({
      error: expect.stringContaining('No picture or video result was found') as string,
    })
  })
})
