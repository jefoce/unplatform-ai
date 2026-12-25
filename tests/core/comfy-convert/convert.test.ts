import { describe, expect, it } from 'vitest'

import { convert, type Converted, feeder, run, textToImage, workflow } from './builder'

/** Mode of the sharpen step in the copy. */
function modeOf(result: Converted) {
  return result.workflow.nodes.find((node) => {
    return node.id === 6
  })?.mode
}

describe('convertWorkflow', () => {
  it('connects a plain workflow without a question and leaves the original alone', () => {
    const source = workflow(textToImage())
    const before = structuredClone(source)
    const result = convert(source)

    expect(source).toEqual(before)
    expect(result.questions).toEqual([])
    expect(result.models[0]?.inputs).toEqual(['prompt', 'size', 'seed'])
    expect(feeder(result, 1, 'width')).toBe('UPAISettings')
    expect(feeder(result, 2, 'text')).toBe('UPAIPrompt')
    expect(feeder(result, 3, 'seed')).toBe('UPAISettings')
  })

  it('does not convert its own copy again and refuses the API format', () => {
    const { workflow: copy } = convert(workflow(textToImage()))

    const again = run(copy)
    const api = run({ '1': {} })

    expect(again.status).toBe('already')
    expect(api.status).toBe('invalid')
  })

  it('leaves an extra step off by default and offers it', () => {
    const spec = textToImage(4)

    spec.nodes.push({
      id: 6,
      type: 'ImageSharpen',
      mode: 4,
      pos: [500, 500],
      outputs: ['IMAGE'],
    })

    spec.wires[3] = [4, 0, 6, 'image', 'IMAGE']
    spec.wires.push([6, 0, 5, 'images', 'IMAGE'])

    const source = {
      ...workflow(spec),
      groups: [
        { title: 'TEXT TO IMAGE', bounding: [-10, -10, 2000, 2000] },
        { title: 'SHARPEN', bounding: [490, 490, 100, 100] },
      ],
    }

    const plain = convert(source)
    const [question] = plain.questions

    expect(question).toMatchObject({ kind: 'extras', defaults: [] })
    expect(modeOf(plain)).toBe(4)
    expect(modeOf(convert(source, { answers: { [question?.id ?? '']: ['1'] } }))).toBe(0)
  })
})

describe('reading the graph', () => {
  it('gives one prompt to both stages of a two-stage workflow', () => {
    const spec = textToImage()

    spec.nodes.push(
      { id: 7, type: 'CLIPTextEncode', outputs: ['CONDITIONING'], widgets: [''] },
      { id: 8, type: 'KSampler', outputs: ['LATENT'], widgets: [1, 'fixed'] },
    )

    spec.wires[2] = [3, 0, 8, 'latent_image', 'LATENT']
    spec.wires.push([7, 0, 8, 'positive', 'CONDITIONING'], [8, 0, 4, 'samples', 'LATENT'])
    const result = convert(workflow(spec))

    expect(result.questions[0]?.defaults).toHaveLength(2)
    expect(feeder(result, 2, 'text')).toBe('UPAIPrompt')
    expect(feeder(result, 7, 'text')).toBe('UPAIPrompt')
  })

  it('follows Set and Get nodes and never drives a mask prompt', () => {
    const spec = textToImage()

    spec.nodes.push(
      { id: 10, type: 'PrimitiveStringMultiline', outputs: ['STRING'], widgets: ['a dog'] },
      { id: 11, type: 'SetNode', widgets: ['PROMPT'] },
      { id: 12, type: 'GetNode', outputs: ['STRING'], widgets: ['PROMPT'] },
      { id: 13, type: 'CLIPTextEncode', outputs: ['CONDITIONING'], widgets: ['head'] },
      { id: 14, type: 'SAM3_VideoTrack', outputs: ['LATENT'] },
    )

    spec.wires[0] = [14, 0, 3, 'latent_image', 'LATENT']

    spec.wires.push(
      [10, 0, 11, 'STRING', 'STRING'],
      [12, 0, 2, 'text', 'STRING'],
      [13, 0, 14, 'conditioning', 'CONDITIONING'],
      [1, 0, 14, 'latent', 'LATENT'],
    )

    const result = convert(workflow(spec))

    expect(feeder(result, 11, 'STRING')).toBe('UPAIPrompt')
    expect(feeder(result, 13, 'text')).toBeUndefined()
    expect(result.models[0]?.notes.join(' ')).toContain('keeps its saved text')
  })

  it('trusts the outputs the author picked in App Mode', () => {
    const spec = textToImage()

    spec.nodes.push({ id: 9, type: 'PreviewImage' })
    spec.wires.push([4, 0, 9, 'images', 'IMAGE'])
    const source = { ...workflow(spec), extra: { linearData: { inputs: [], outputs: [9] } } }

    expect(convert(source).models[0]?.id).toBe('m9')
  })

  it('refuses a timeline editor instead of guessing', () => {
    const spec = textToImage()

    spec.nodes[1] = { id: 2, type: 'LTXDirector', outputs: ['CONDITIONING'] }

    const result = run(workflow(spec))

    expect(result.status).toBe('nothing')

    expect(result).toMatchObject({
      models: [{ blocked: expect.stringContaining('its own editor') as string }],
    })
  })
})
