import { describe, expect, it } from 'vitest'

import { copyName, exportId, uniqueId } from '@/core/comfy-convert/copy-name'

import { convert, run, textToImage, workflow } from './builder'

const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const SAVE = { id: 9, type: 'SaveImage', mode: 0 }

function place(type: string, index: number) {
  return { id: index + 1, type, mode: 0 }
}

function nested(definitions: Record<string, string[]>) {
  const subgraphs = Object.entries(definitions).map(([id, types]) => {
    return { id, nodes: types.map(place), links: [] }
  })

  return { nodes: [place(ID, 0), SAVE], links: [], definitions: { subgraphs } }
}

describe('damaged and oversized files', () => {
  it.each([
    ['a subgraph inside itself', { [ID]: [ID] }],
    ['two subgraphs inside each other', { [ID]: [OTHER], [OTHER]: [ID] }],
  ])('refuses %s', (_, definitions) => {
    expect(run(nested(definitions))).toMatchObject({ status: 'invalid' })
  })

  it.each([[[0, 20]], [[20, 0]]])('counts nesting the same in any order: %j', (order) => {
    const levels = Array.from({ length: 34 }, (_, level) => {
      return [`level-${String(level)}`, [`level-${String(level + 1)}`]]
    })

    const value = nested(Object.fromEntries(levels))

    value.nodes = [
      ...order.map((level, index) => {
        return place(`level-${String(level)}`, index)
      }),
      SAVE,
    ]

    expect(run(value)).toMatchObject({
      status: 'invalid',
      error: expect.stringContaining('nested too deeply') as string,
    })
  })

  it('refuses a small file that grows beyond any use', () => {
    const levels = Array.from({ length: 18 }, (_, level) => {
      const next = `level-${String(level + 1)}`

      return [level === 0 ? ID : `level-${String(level)}`, [next, next]]
    })

    expect(run(nested(Object.fromEntries(levels)))).toMatchObject({
      status: 'invalid',
      error: expect.stringContaining('too large') as string,
    })
  })

  it('ignores a damaged App Mode entry and says so', () => {
    const linearData = { inputs: [['graph:%E0%A4%A:text', 'text']], outputs: [5] }
    const result = convert({ ...workflow(textToImage()), extra: { linearData } })

    expect(result.warnings[0]).toContain('App Mode')
  })
})

const NEEDS_MASK = {
  input: { required: { mask: ['MASK', {}], latent: ['LATENT', {}] } },
  output: ['LATENT'],
}

const MASK_INFO = {
  NeedsMask: NEEDS_MASK,
  MakeMask: { input: { required: {} }, output: ['MASK'] },
}

/** Text to video whose sampler gets its latent through a node that must have a mask. */
function masked() {
  const spec = textToImage()

  spec.nodes[4] = { id: 5, type: 'VHS_VideoCombine', widgets: { frame_rate: 24 } }
  spec.nodes.push({ id: 7, type: 'NeedsMask', outputs: ['LATENT'] })
  spec.wires[0] = [7, 0, 3, 'latent_image', 'LATENT']
  spec.wires.push([1, 0, 7, 'latent', 'LATENT'])

  return spec
}

describe('only complete copies count as converted', () => {
  it('creates nothing from a result without a source', () => {
    expect(run({ nodes: [SAVE], links: [] })).toMatchObject({ status: 'nothing' })
  })

  it('creates nothing when no part is ticked', () => {
    const spec = textToImage()

    spec.nodes.push({ id: 8, type: 'LoadImage', outputs: ['IMAGE'] }, { id: 9, type: 'SaveImage' })
    spec.wires.push([8, 0, 9, 'images', 'IMAGE'])

    const result = run(workflow(spec), { answers: { models: [] } })

    expect(result).toMatchObject({ status: 'nothing' })
    expect(result).not.toHaveProperty('workflow')
  })

  it('does not call loose Unplatform nodes a finished workflow', () => {
    const nodes = [
      { id: 1, type: 'UPAIModel', mode: 2 },
      { id: 2, type: 'UPAIOutput', mode: 0 },
    ]

    expect(run({ nodes, links: [] })).toMatchObject({ status: 'invalid' })
  })

  it('creates nothing while a required input is empty', () => {
    const value = workflow(masked())

    value.nodes
      .find((node) => {
        return node.id === 7
      })
      ?.inputs.push({ name: 'mask', type: 'MASK', link: 999 })

    expect(run(value, { objectInfo: { NeedsMask: NEEDS_MASK } })).toMatchObject({
      status: 'nothing',
      models: [{ blocked: expect.stringContaining('needs "mask"') as string }],
    })
  })

  it('notices a required input the saved file does not even list', () => {
    expect(run(workflow(masked()), { objectInfo: MASK_INFO })).toMatchObject({
      status: 'nothing',
      models: [{ blocked: expect.stringContaining('needs "mask"') as string }],
    })
  })

  it('does not ask for values that ComfyUI fills from a box', () => {
    const boxes = {
      mask: ['MASK', {}],
      latent: ['LATENT', {}],
      steps: ['INT', { default: 1 }],
      color: ['COLOR_PICKER', {}],
      crop: ['LATENT', { default: {}, socketless: true }],
    }

    const spec = masked()

    spec.nodes.push({ id: 8, type: 'MakeMask', outputs: ['MASK'] })
    spec.wires.push([8, 0, 7, 'mask', 'MASK'])

    const NeedsMask = { ...NEEDS_MASK, input: { required: boxes } }

    expect(run(workflow(spec), { objectInfo: { ...MASK_INFO, NeedsMask } }).status).toBe(
      'converted',
    )
  })

  it('creates nothing that would keep using the saved file', () => {
    const spec = masked()

    spec.nodes.push({ id: 6, type: 'VHS_LoadVideoFFmpeg', outputs: ['IMAGE', 'MASK', 'AUDIO'] })
    spec.wires.push([6, 1, 7, 'mask', 'MASK'])

    expect(run(workflow(spec), { objectInfo: { NeedsMask: NEEDS_MASK } })).toMatchObject({
      status: 'nothing',
      models: [{ blocked: expect.stringContaining('saved file') as string }],
    })
  })

  it('uses the field names this ComfyUI reports', () => {
    const spec = textToImage()

    spec.wires[3] = [4, 0, 5, 'photo', 'IMAGE']

    const objectInfo = {
      SaveImage: { input: { required: { photo: ['IMAGE', {}] } }, output: [], output_node: true },
    }

    const { workflow: copy } = convert(workflow(spec), { objectInfo })

    expect(
      copy.nodes.map((node) => {
        return node.type
      }),
    ).toContain('UPAIOutput')
  })
})

describe('inputs that parts share', () => {
  const upload = { input: { required: { image: [[], { image_upload: true }] } }, output: ['IMAGE'] }

  it('asks which result to use when two come from one file', () => {
    const spec = {
      nodes: [
        { id: 1, type: 'MyLoader', outputs: ['IMAGE'] },
        { id: 2, type: 'ImageInvert', outputs: ['IMAGE'] },
        { id: 3, type: 'SaveImage' },
        { id: 4, type: 'SaveImage' },
      ],
      wires: [
        [1, 0, 2, 'image', 'IMAGE'],
        [2, 0, 3, 'images', 'IMAGE'],
        [1, 0, 4, 'images', 'IMAGE'],
      ] satisfies ReturnType<typeof textToImage>['wires'],
    }

    const result = convert(workflow(spec), { objectInfo: { MyLoader: upload } })

    expect(result.models).toHaveLength(1)
    expect(result.questions[0]?.kind).toBe('result')
  })

  it('leaves out a part whose prompt box another part already uses', () => {
    const second = textToImage()
    const spec = textToImage()

    for (const node of second.nodes) {
      spec.nodes.push({ ...node, id: node.id + 10 })
    }

    for (const [from, slot, to, input, type] of second.wires) {
      spec.wires.push([from + 10, slot, to + 10, input, type])
    }

    spec.nodes.push(
      { id: 30, type: 'PrimitiveStringMultiline', outputs: ['STRING'], widgets: ['a dog'] },
      { id: 31, type: 'SetNode', widgets: ['PROMPT'] },
      { id: 32, type: 'GetNode', outputs: ['STRING'], widgets: ['PROMPT'] },
    )

    spec.wires.push(
      [30, 0, 31, 'STRING', 'STRING'],
      [32, 0, 2, 'text', 'STRING'],
      [32, 0, 12, 'text', 'STRING'],
    )

    const { models } = convert(workflow(spec))

    expect(
      models.map((model) => {
        return model.isSelected
      }),
    ).toEqual([true, false])

    expect(models[1]?.blocked).toContain('shares an input')
  })
})

describe('names and ids', () => {
  it('gives every copy an id no other workflow has', () => {
    const existing = ['A (Unplatform)', 'я']
    const long = 'x'.repeat(100)

    expect(copyName('a', existing)).toBe('a (Unplatform 2)')
    expect(copyName('Привіт', existing)).toBe('Привіт (Unplatform)')
    expect(exportId(copyName(long, []))).not.toBe(exportId(copyName(long, [copyName(long, [])])))
  })

  it('keeps numbered ids inside the limit', () => {
    const long = 'y'.repeat(80)
    const first = uniqueId(long, new Set())
    const second = uniqueId(long, new Set([first]))

    expect(second).toHaveLength(64)
    expect(second).not.toBe(first)
    expect(uniqueId('A B', new Set(['a-b']))).toBe('a-b-2')
  })
})
