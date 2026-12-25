import { describe, expect, it } from 'vitest'

import { convert, feeder, run, textToImage, workflow } from './builder'

const TEXT = { name: 'text', type: 'STRING', link: null, widget: { name: 'text' } }

/** The latent reaches the sampler only through a hidden wire. */
function everywhere() {
  const value = workflow(textToImage())
  const sampler = value.nodes[2]

  value.links = value.links.filter((link) => {
    return link[0] !== 1
  })

  // The pack leaves the id of its temporary wire behind.
  expect(sampler?.inputs[0]?.link).toBe(1)

  value.nodes.push({
    ...(sampler as (typeof value.nodes)[number]),
    id: 20,
    type: 'Anything Everywhere',
    outputs: [],
    inputs: [{ name: 'anything', type: 'LATENT', link: 2 }],
  })

  const wire = { downstream: 3, downstream_slot: 0, upstream: '1', upstream_slot: 0 }

  return { value, ue_links: [{ ...wire, type: 'LATENT' }] }
}

/** Loads pictures into one node. Each entry lists what the node reads from that file. */
function pictures(uses: readonly (readonly ('IMAGE' | 'MASK')[])[]) {
  const loaders = uses.map((_, index) => {
    return {
      id: 10 + index,
      type: 'LoadImage',
      outputs: ['IMAGE', 'MASK'],
      pos: [0, index * 100] as [number, number],
    }
  })

  const wires = uses.flatMap((types, index) => {
    return types.map((type) => {
      const slot = Number(type === 'MASK')

      return [10 + index, slot, 1, `${type}_${String(index)}`, type] as const
    })
  })

  return workflow({
    nodes: [
      { id: 1, type: 'ImageUpscaleWithModel', outputs: ['IMAGE'] },
      { id: 2, type: 'SaveImage' },
      ...loaders,
    ],
    wires: [[1, 0, 2, 'images', 'IMAGE'], ...wires],
  })
}

function widgetsOf(value: ReturnType<typeof pictures>, type: string) {
  return convert(value)
    .workflow.nodes.filter((node) => {
      return node.type === type
    })
    .map((node) => {
      return (node.widgets_values as unknown[]).slice(0, 2)
    })
}

/** Problems found in 821 popular workflows from Civitai and GitHub. */
describe('hidden connections', () => {
  it('turns them into real wires and switches the sender off', () => {
    const { value, ue_links } = everywhere()
    const result = convert({ ...value, extra: { ue_links } })

    expect(result.models[0]?.inputs).toContain('size')
    expect(feeder(result, 3, 'latent_image')).toBe('EmptyLatentImage')

    const sender = result.workflow.nodes.find((node) => {
      return node.id === 20
    })

    expect(sender?.mode).toBe(2)
    expect(result.workflow.extra?.ue_links).toEqual([])
  })

  it('refuses a file that does not list them', () => {
    expect(run(everywhere().value)).toMatchObject({
      status: 'invalid',
      error: expect.stringContaining('Anything Everywhere') as string,
    })
  })
})

describe('nodes this ComfyUI does not know', () => {
  it('learns a node from the connections in the file', () => {
    const value = workflow(textToImage())
    const [, encoder] = value.nodes

    Object.assign(encoder ?? {}, {
      type: 'OtherPackTextEncode',
      inputs: [{ name: 'clip', type: 'OTHER_CLIP', link: null }, TEXT],
      widgets_values: ['a cat'],
    })

    expect(feeder(convert(value), 2, 'text')).toBe('UPAIPrompt')
  })

  it('trusts the file when a broken pack describes itself wrongly', () => {
    const spec = textToImage()

    spec.nodes[4] = { id: 5, type: 'OtherSave', outputs: [] }
    const broken = { input: { required: { error: ['STRING', {}] } }, output: ['IMAGE'] }

    expect(convert(workflow(spec), { objectInfo: { OtherSave: broken } }).models).toHaveLength(1)
  })
})

describe('the result', () => {
  it('prefers a preview that is on over a save node that is off', () => {
    const spec = textToImage()

    spec.nodes[4] = { id: 5, type: 'SaveImage', mode: 4 }
    spec.nodes.push({ id: 6, type: 'PreviewImage' })
    spec.wires.push([4, 0, 6, 'images', 'IMAGE'])

    expect(
      convert(workflow(spec)).models.map((model) => {
        return model.id
      }),
    ).toEqual(['m6'])
  })

  it.each(['workflow/Decoder', 'workflow>Decoder'])(
    'asks to unpack an old group node: %s',
    (type) => {
      const spec = textToImage()

      spec.nodes[3] = { id: 4, type, outputs: ['IMAGE'] }

      expect(run(workflow(spec))).toMatchObject({
        status: 'nothing',
        models: [{ blocked: expect.stringContaining('old group node') as string }],
      })
    },
  )

  it('falls back to a preview when the save node leads nowhere', () => {
    const spec = textToImage()

    spec.nodes[4] = { id: 5, type: 'PreviewImage' }
    spec.nodes.push({ id: 6, type: 'EmptyImage', outputs: ['IMAGE'] }, { id: 7, type: 'SaveImage' })
    spec.wires.push([6, 0, 7, 'images', 'IMAGE'])

    expect(convert(workflow(spec)).models).toContainEqual(
      expect.objectContaining({ id: 'm5', isSelected: true }),
    )
  })
})

describe('files other tools leave behind', () => {
  it('skips empty connection rows', () => {
    const value = workflow(textToImage())

    expect(
      run({ ...value, links: [[null, null, null, null, null, null], ...value.links] }).status,
    ).toBe('converted')
  })

  it('keeps the newer file layout, which loses connections written the old way', () => {
    const value = workflow(textToImage())

    const links = value.links.map(([id, origin, slot, target, input, type]) => {
      return {
        id,
        origin_id: origin,
        origin_slot: slot,
        target_id: target,
        target_slot: input,
        type,
      }
    })

    const state = { lastNodeId: 5, lastLinkId: links.length }
    const copy = convert({ ...value, links, version: 1, state }).workflow

    expect(
      copy.links.every((link) => {
        return !Array.isArray(link)
      }),
    ).toBe(true)

    expect(copy).not.toHaveProperty('last_link_id')

    expect(copy.state).toEqual({
      lastNodeId: Math.max(
        ...copy.nodes.map((node) => {
          return node.id
        }),
      ),
      lastLinkId: Math.max(
        ...copy.links.map((link) => {
          return Number('id' in link ? link.id : 0)
        }),
      ),
    })
  })

  it.each([
    ['PreviewAudio', 'AUDIO', 'sound'],
    ['ShowText|pysssss', 'STRING', 'text'],
    ['Preview3D', 'MESH', '3D models'],
    ['OtherImageSaver', 'OTHER_PIPELINE', 'Install the pack'],
  ])('says why %s gives the app nothing', (type, carried, reason) => {
    const nodes = [
      { id: 1, type: 'Maker', outputs: [carried] },
      { id: 2, type },
    ]

    expect(run(workflow({ nodes, wires: [[1, 0, 2, 'in', carried]] }))).toMatchObject({
      status: 'invalid',
      error: expect.stringContaining(reason) as string,
    })
  })
})

describe('prompts', () => {
  it('finds a prompt that also builds the negative text', () => {
    const spec = textToImage()

    spec.nodes.push(
      { id: 6, type: 'PrimitiveStringMultiline', outputs: ['STRING'], widgets: ['a cat'] },
      { id: 7, type: 'AutoNegative', outputs: ['STRING'] },
      { id: 8, type: 'CLIPTextEncode', outputs: ['CONDITIONING'], widgets: [''] },
    )

    spec.wires.push(
      [6, 0, 2, 'text', 'STRING'],
      [6, 0, 7, 'postive_prompt', 'STRING'],
      [7, 0, 8, 'text', 'STRING'],
      [8, 0, 3, 'negative', 'CONDITIONING'],
    )

    expect(convert(workflow(spec)).models[0]?.inputs).toContain('prompt')
  })

  it('controls both texts when one node mixes them', () => {
    const spec = textToImage()

    spec.nodes.push(
      { id: 6, type: 'PrimitiveStringMultiline', outputs: ['STRING'], widgets: ['a cat'] },
      { id: 7, type: 'PrimitiveStringMultiline', outputs: ['STRING'], widgets: ['blurry'] },
      { id: 8, type: 'TextMixer', outputs: ['STRING'] },
      { id: 9, type: 'CLIPTextEncode', outputs: ['CONDITIONING'], widgets: [''] },
    )

    spec.wires.push(
      [6, 0, 8, 'positive', 'STRING'],
      [7, 0, 8, 'negative', 'STRING'],
      [8, 0, 2, 'text', 'STRING'],
      [7, 0, 9, 'text', 'STRING'],
      [9, 0, 3, 'negative', 'CONDITIONING'],
    )

    const result = convert(workflow(spec))

    expect(feeder(result, 8, 'positive')).toBe('UPAIPrompt')
    expect(feeder(result, 9, 'text')).toBe('UPAIPrompt')
  })

  it('replaces a prompt builder from an unknown pack', () => {
    const spec = textToImage()

    spec.nodes.push({ id: 6, type: 'WildcardList', outputs: ['STRING'], widgets: ['__cats__'] })
    spec.wires.push([6, 0, 2, 'text', 'STRING'])

    expect(feeder(convert(workflow(spec)), 2, 'text')).toBe('UPAIPrompt')
  })

  it('keeps text that is read from a picture', () => {
    const spec = textToImage()

    spec.nodes.push(
      { id: 6, type: 'LoadImage', outputs: ['IMAGE', 'MASK'], widgets: ['a.png'] },
      { id: 7, type: 'Captioner', outputs: ['STRING'] },
    )

    spec.wires.push([6, 0, 7, 'image', 'IMAGE'], [7, 0, 2, 'text', 'STRING'])

    expect(feeder(convert(workflow(spec)), 2, 'text')).toBe('Captioner')
  })
})

describe('picture numbers', () => {
  it('gives low numbers to masks and leaves no gap', () => {
    const plain = ['IMAGE'] as const
    const both = ['IMAGE', 'MASK'] as const

    expect(widgetsOf(pictures([plain, plain, plain, plain, both]), 'UPAIMask')).toEqual([[1, 1]])
    expect(widgetsOf(pictures([['MASK'], plain]), 'UPAIMask')).toEqual([[1, 2]])
  })

  it('says when a mask cannot be sent', () => {
    const uses = Array.from({ length: 5 }, () => {
      return ['IMAGE', 'MASK'] as const
    })

    expect(run(pictures(uses))).toMatchObject({
      status: 'nothing',
      models: [{ blocked: expect.stringContaining('mask on picture 5') as string }],
    })
  })
})
