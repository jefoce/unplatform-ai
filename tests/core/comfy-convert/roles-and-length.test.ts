import { describe, expect, it } from 'vitest'

import { convert, feeder, run, textToImage, workflow } from './builder'

type Wires = ReturnType<typeof textToImage>['wires']

function chain(...types: string[]) {
  const nodes = ['LoadImage', ...types, 'SaveImage'].map((type, index) => {
    return { id: index + 1, type, outputs: ['IMAGE'] }
  })

  const wires: Wires = nodes.slice(1).map((node) => {
    return [node.id - 1, 0, node.id, node.type === 'SaveImage' ? 'images' : 'image', 'IMAGE']
  })

  return workflow({ nodes, wires })
}

describe('where the app shows a part', () => {
  const MAKER = {
    input: { required: { image: ['IMAGE', {}], model: ['STRING', {}], seed: ['INT', {}] } },
    output: ['IMAGE'],
  }

  const objectInfo = { MyGenerator: MAKER, SeedVR2VideoUpscaleSampler: MAKER }

  it.each([
    [['MyGenerator', 'ImageUpscaleWithModel'], 'generate'],
    [['MyGenerator', 'SeedVR2VideoUpscaleSampler'], 'generate'],
    [['SeedVR2VideoUpscaleSampler'], 'upscale'],
    [['ImageUpscaleWithModel'], 'upscale'],
  ])('%j is a %s part', (types, role) => {
    expect(convert(chain(...types), { objectInfo }).models[0]?.role).toBe(role)
  })
})

function online(required: object, widgets: unknown[]) {
  const value = workflow({
    nodes: [
      { id: 1, type: 'OnlineVideo', outputs: ['VIDEO'], widgets },
      { id: 2, type: 'SaveVideo' },
    ],
    wires: [[1, 0, 2, 'video', 'VIDEO']],
  })

  return { value, objectInfo: { OnlineVideo: { input: { required }, output: ['VIDEO'] } } }
}

function settings(result: ReturnType<typeof convert>) {
  const widgets = result.workflow.nodes.find((node) => {
    return node.type === 'UPAISettings'
  })?.widgets_values as unknown[]

  const [min, max, value, step] = widgets.slice(6, 10)

  return { min, max, value, step }
}

describe('the length of a video', () => {
  const ONLINE = { prompt: ['STRING', {}], duration: ['INT', { default: 5, min: 4, max: 8 }] }

  it('is found on a service that has no size', () => {
    const { value, ...info } = online({ ...ONLINE, duration: ['FLOAT', {}] }, ['a cat', 5.5])
    const result = convert(value, info)

    expect(result.models[0]?.inputs).toEqual(['prompt', 'length'])
    expect(feeder(result, 1, 'duration')).toBe('UPAISettings')
  })

  it('stays inside what the node accepts, and rounds for a whole-number box', () => {
    const { value, ...info } = online(ONLINE, ['a cat', 6])
    const result = convert(value, info)

    expect(settings(result)).toEqual({ min: 4, max: 8, value: 6, step: 1 })
    expect(feeder(result, 1, 'duration')).toBe('ComfyMathExpression')
  })

  it('stays as saved when the number can be no number of seconds', () => {
    const { value, ...info } = online({ ...ONLINE, duration: ['INT', {}] }, ['a cat', 5000])
    const [model] = convert(value, info).models

    expect(model?.inputs).toEqual(['prompt'])
    expect(model?.notes).toContain('The length stays as saved.')
  })

  it('is not taken from a node that only trims', () => {
    const { value, ...info } = online({ image: ['IMAGE', {}], length: ['INT', {}] }, [16])

    expect(run(value, info)).toMatchObject({ status: 'nothing' })
  })

  it('is asked for when two boxes could set it', () => {
    const spec = textToImage()
    const latent = { type: 'EmptyHunyuanLatentVideo', outputs: ['LATENT'] }

    spec.nodes[0] = { id: 1, ...latent, widgets: [848, 480, 81, 1] }
    spec.nodes[4] = { id: 5, type: 'VHS_VideoCombine', widgets: { frame_rate: 16 } }
    spec.nodes.push({ id: 6, ...latent, widgets: [848, 480, 49, 1] })
    spec.wires.push([6, 0, 3, 'other', 'LATENT'])

    const result = convert(workflow(spec))

    const question = result.questions.find((item) => {
      return item.kind === 'length'
    })

    expect(question?.options).toHaveLength(3)

    const [box] = question?.options ?? []
    const answers = { [question?.id ?? '']: [box?.value ?? ''] }

    expect(result.models[0]?.inputs).not.toContain('length')
    expect(convert(workflow(spec), { answers }).models[0]?.inputs).toContain('length')
  })
})

describe('parts without a prompt or a file', () => {
  it('says what the app can still change', () => {
    const spec = textToImage()

    spec.nodes[1] = { id: 2, type: 'SavedConditioning', outputs: ['CONDITIONING'] }

    expect(convert(workflow(spec)).models[0]?.notes.join(' ')).toContain(
      'No prompt or file was found',
    )
  })
})
